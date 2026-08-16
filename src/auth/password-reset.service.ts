import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { ConfigType } from '@nestjs/config';
import { DataSource, IsNull, Repository } from 'typeorm';
import { createHash, randomBytes } from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import * as bcrypt from 'bcrypt';

import config from '../config';
import { User } from '../users/entities/user.entity';
import { UserSession } from '../users/entities/user-session.entity';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { MailerService } from '../mail/services/mailer.service';
import {
  logoAttachment,
  renderPasswordReset,
} from '../mail/templates/password-reset.template';
import { AuditWriterService } from '../audit/services/audit-writer.service';
import type { RequestInfo } from '../audit/decorators/request-info.decorator';
import { AuditAction, SessionStatus, UserStatus } from '../utils/enums';
import { SuccessResponse } from '../utils/models/success';

/** Coste de bcrypt, el mismo que usa AuthService para el resto de claves. */
const BCRYPT_ROUNDS = 12;

/**
 * Bytes de aleatoriedad del token. 32 bytes son 256 bits: no se adivinan, y en
 * base64url caben en una query sin necesitar escapes.
 */
const TOKEN_BYTES = 32;

/**
 * Restablecimiento de contraseña sin sesión.
 *
 * Va aparte de `AuthService` porque es otra responsabilidad —emitir y canjear
 * un token de un solo uso— y `AuthService` ya lleva registro, inicio de sesión,
 * rotación de tokens y gestión de la cuenta.
 *
 * Las tres decisiones que importan, todas de seguridad:
 *
 * 1. **`requestReset` responde siempre lo mismo**, exista la cuenta o no. Si
 *    contestara distinto, el formulario se convertiría en un comprobador de
 *    correos: cualquiera podría averiguar qué direcciones tienen cuenta en
 *    Nicore y pasar a probar contraseñas contra ellas.
 * 2. **El correo se manda sin esperarlo.** Aparte de que la respuesta sale
 *    antes, evita que el tiempo delate lo que el mensaje calla: si la petición
 *    tardara medio segundo más cuando la cuenta existe —lo que cuesta hablar con
 *    el servidor SMTP— el enumerado se haría igual, cronómetro en mano.
 * 3. **El token se canjea con un `UPDATE` condicional**, no leyendo y luego
 *    escribiendo. Dos peticiones simultáneas con el mismo enlace pasarían las
 *    dos la comprobación de "sin usar" antes de que ninguna lo marcara.
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(PasswordResetToken)
    private readonly tokenRepo: Repository<PasswordResetToken>,
    private readonly dataSource: DataSource,
    private readonly mailer: MailerService,
    private readonly audit: AuditWriterService,
    @Inject(config.KEY)
    private readonly configService: ConfigType<typeof config>,
  ) {}

  /**
   * Emite un token y manda el correo con el enlace.
   *
   * Devuelve el mismo mensaje siempre. No es cortesía: es lo que impide que
   * este formulario sirva para averiguar quién tiene cuenta.
   */
  async requestReset(
    email: string,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const generic: SuccessResponse = {
      status: 'ok',
      message:
        'Si esa dirección tiene una cuenta, te va a llegar un correo con el enlace.',
    };

    const user = await this.userRepo.findOne({
      where: { email: email.trim().toLowerCase() },
    });

    // Una cuenta desactivada o suspendida tampoco recibe enlace: recuperar la
    // contraseña no debe ser la puerta de atrás para revivir un acceso que
    // alguien cerró a propósito.
    if (!user || user.status !== UserStatus.ACTIVE || !user.email) {
      return generic;
    }

    // Los enlaces anteriores que siguieran vivos se queman. Si alguien pide dos
    // veces porque el primer correo tardó, solo debe funcionar el último.
    await this.tokenRepo.update(
      { userId: user.id, usedAt: IsNull() },
      { usedAt: new Date() },
    );

    const token = randomBytes(TOKEN_BYTES).toString('base64url');
    const ttl = this.configService.passwordResetTtlMinutes;

    await this.tokenRepo.save(
      this.tokenRepo.create({
        uuid: uuidv4(),
        userId: user.id,
        tokenHash: this.hash(token),
        expiresAt: new Date(Date.now() + ttl * 60_000),
        ipAddress: request?.ipAddress,
        userAgent: request?.userAgent,
      }),
    );

    const mail = renderPasswordReset({
      // `firstname` es opcional en el esquema. Antes que abrir el correo con
      // "Hola, undefined", se cae a un saludo sin nombre.
      firstname: user.firstname?.trim() || 'de nuevo',
      resetUrl: this.buildUrl(token),
      ttlMinutes: ttl,
    });

    // Sin `await`: ver el punto 2 de la cabecera. `send` no lanza nunca, así
    // que no queda ninguna promesa rechazada suelta.
    void this.mailer.send({
      to: user.email,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      attachments: [logoAttachment()],
    });

    return generic;
  }

  /**
   * Canjea el token y deja la contraseña nueva.
   *
   * Cierra además **todas** las sesiones abiertas del usuario. Quien restablece
   * suele hacerlo porque sospecha que alguien más entró; dejar viva la sesión
   * del intruso vaciaría de sentido el cambio.
   */
  async reset(
    token: string,
    newPassword: string,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    // Un solo mensaje para "no existe", "ya se usó" y "venció". Distinguirlos
    // le diría a quien prueba tokens al azar cuándo acertó uno.
    const invalid = new BadRequestException(
      'El enlace no es válido o ya venció. Pedí uno nuevo.',
    );

    const row = await this.tokenRepo.findOne({
      where: { tokenHash: this.hash(token) },
    });
    if (!row) throw invalid;

    const user = await this.userRepo.findOne({ where: { id: row.userId } });
    if (!user || user.status !== UserStatus.ACTIVE) throw invalid;

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

    await this.dataSource.transaction(async (manager) => {
      // El `WHERE` lleva la condición de canje. Si otra petición se adelantó,
      // esto afecta cero filas y la transacción se deshace: dos pestañas con el
      // mismo enlace no pueden cambiar la contraseña dos veces.
      const claimed = await manager
        .getRepository(PasswordResetToken)
        .createQueryBuilder()
        .update()
        .set({ usedAt: new Date() })
        .where('id = :id', { id: row.id })
        .andWhere('used_at IS NULL')
        .andWhere('expires_at > CURRENT_TIMESTAMP')
        .execute();

      if (claimed.affected !== 1) throw invalid;

      await manager
        .getRepository(User)
        .update({ id: user.id }, { passwordHash });

      await manager.getRepository(UserSession).update(
        { userId: user.id, status: SessionStatus.ACTIVE },
        {
          status: SessionStatus.REVOKED,
          revokedAt: new Date(),
          refreshTokenHash: null as never,
        },
      );

      await this.audit.record(
        {
          action: AuditAction.PASSWORD_RESET,
          entityType: 'users',
          entityId: user.uuid,
          description: `Restableció su contraseña desde el enlace enviado a ${user.email}`,
          userId: user.id,
          request,
        },
        manager,
      );
    });

    this.logger.log(`Contraseña restablecida para el usuario ${user.uuid}`);

    return {
      status: 'ok',
      uuid: user.uuid,
      message: 'Contraseña actualizada. Ya podés entrar con la nueva.',
    };
  }

  /**
   * Comprueba si un token sirve, sin canjearlo.
   *
   * La pantalla lo llama al abrirse para no pedirle a alguien que escriba dos
   * veces una contraseña nueva y enterarse después de que el enlace venció.
   */
  async isValid(token: string): Promise<boolean> {
    const row = await this.tokenRepo.findOne({
      where: { tokenHash: this.hash(token) },
    });

    return Boolean(
      row && !row.usedAt && row.expiresAt.getTime() > Date.now(),
    );
  }

  // ─── Helpers internos ───────────────────────────────────────────────────────

  /**
   * SHA-256 y no bcrypt. El razonamiento largo está en la migración
   * `1756000000000-PasswordResetTokens`: en resumen, bcrypt no se puede indexar
   * y su lentitud no aporta nada frente a un secreto de 256 bits aleatorios.
   */
  private hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  /**
   * Usa `storeUrl` y no `frontend.url`: esa última admite varios orígenes
   * separados por coma para el CORS, y concatenarle una ruta daría un enlace
   * roto que solo se vería en la bandeja de quien lo recibe.
   */
  private buildUrl(token: string): string {
    const base = this.configService.frontend.storeUrl.replace(/\/+$/, '');
    return `${base}/auth/reset-password?token=${encodeURIComponent(token)}`;
  }
}
