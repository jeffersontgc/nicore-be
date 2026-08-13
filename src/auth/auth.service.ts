import {
  Injectable,
  Inject,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import type { ConfigType } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import ms, { StringValue } from 'ms';

import config from '../config';
import { User } from '../users/entities/user.entity';
import { UserSession } from '../users/entities/user-session.entity';
import { UsersService } from '../users/services/users.service';
import { UserStatus, SessionStatus } from '../utils/enums';
import { RegisterInput } from './dto/register.input';
import { LoginInput } from './dto/login.input';
import { ChangePasswordInput } from './dto/change-password.input';
import { SuccessResponse } from '../utils/models/success';

/** Metadatos de la petición que se guardan en la sesión. */
export interface SessionMetadata {
  ipAddress?: string;
  userAgent?: string;
  deviceName?: string;
}

/** Par de tokens emitidos junto al usuario autenticado. */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: User;
}

/** Payload firmado dentro del refresh token. */
interface RefreshPayload {
  /** uuid del usuario */
  sub: string;
  /** uuid de la sesión — permite revocar un dispositivo concreto */
  sid: string;
}

/** Coste de bcrypt. 12 rondas es el mínimo recomendado hoy. */
const BCRYPT_ROUNDS = 12;

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(UserSession)
    private readonly sessionRepo: Repository<UserSession>,
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
    @Inject(config.KEY)
    private readonly configService: ConfigType<typeof config>,
  ) {}

  // ─── Registro e inicio de sesión ────────────────────────────────────────────

  /**
   * Registra un usuario nuevo y abre su primera sesión.
   * La creación del usuario y su membresía (`users_tenants`) la resuelve
   * UsersService dentro de una transacción.
   */
  async register(
    input: RegisterInput,
    meta: SessionMetadata = {},
  ): Promise<AuthTokens> {
    const user = await this.usersService.create(input);
    return this.issueTokens(user, meta);
  }

  /**
   * Valida credenciales y abre una sesión.
   * El mensaje de error es genérico a propósito: no revela si el correo existe.
   */
  async login(
    input: LoginInput,
    meta: SessionMetadata = {},
  ): Promise<AuthTokens> {
    const user = await this.userRepo.findOne({
      where: { email: input.email.toLowerCase() },
    });

    if (
      !user?.passwordHash ||
      !(await bcrypt.compare(input.password, user.passwordHash))
    ) {
      throw new UnauthorizedException('Credenciales inválidas');
    }
    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('La cuenta no está activa');
    }

    user.lastLoginAt = new Date();
    await this.userRepo.save(user);

    return this.issueTokens(user, {
      ...meta,
      deviceName: input.deviceName ?? meta.deviceName,
    });
  }

  // ─── Ciclo de vida de los tokens ────────────────────────────────────────────

  /**
   * Rota el par de tokens a partir de un refresh token válido.
   * Al rotar se invalida el refresh anterior (detecta reutilización de tokens).
   */
  async refresh(
    refreshToken: string | undefined,
    meta: SessionMetadata = {},
  ): Promise<AuthTokens> {
    if (!refreshToken) throw new UnauthorizedException('Refresh token ausente');

    let payload: RefreshPayload;
    try {
      payload = this.jwtService.verify<RefreshPayload>(refreshToken, {
        secret: this.configService.jwt.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Refresh token inválido o expirado');
    }

    const session = await this.sessionRepo.findOne({
      where: { uuid: payload.sid },
      relations: { user: true },
    });

    if (!session || session.status !== SessionStatus.ACTIVE) {
      throw new UnauthorizedException('Sesión revocada o inexistente');
    }
    if (session.expiresAt && session.expiresAt < new Date()) {
      await this.revokeSession(session, SessionStatus.EXPIRED);
      throw new UnauthorizedException('Sesión expirada');
    }
    if (
      !session.refreshTokenHash ||
      !(await bcrypt.compare(refreshToken, session.refreshTokenHash))
    ) {
      // El token no coincide con el almacenado: posible reutilización de un
      // token ya rotado. Se revoca la sesión completa por seguridad.
      await this.revokeSession(session, SessionStatus.REVOKED);
      throw new UnauthorizedException('Refresh token inválido');
    }

    const user = session.user;
    if (user.status !== UserStatus.ACTIVE) {
      await this.revokeSession(session, SessionStatus.REVOKED);
      throw new UnauthorizedException('La cuenta no está activa');
    }

    return this.rotateSession(session, user, meta);
  }

  /** Cierra la sesión asociada al refresh token recibido. */
  async logout(refreshToken?: string): Promise<SuccessResponse> {
    if (!refreshToken) return { status: 'ok', message: 'Sesión cerrada' };

    try {
      const payload = this.jwtService.verify<RefreshPayload>(refreshToken, {
        secret: this.configService.jwt.refreshSecret,
      });
      const session = await this.sessionRepo.findOne({
        where: { uuid: payload.sid },
      });
      if (session) await this.revokeSession(session, SessionStatus.REVOKED);
    } catch {
      // Un token inválido no debe impedir cerrar sesión en el cliente.
    }

    return { status: 'ok', message: 'Sesión cerrada' };
  }

  /** Revoca todas las sesiones activas del usuario (cerrar sesión en todos los dispositivos). */
  async logoutAll(userUuid: string): Promise<SuccessResponse> {
    const user = await this.findActiveUser(userUuid);
    await this.sessionRepo.update(
      { userId: user.id, status: SessionStatus.ACTIVE },
      {
        status: SessionStatus.REVOKED,
        revokedAt: new Date(),
        refreshTokenHash: null as never,
      },
    );
    return { status: 'ok', message: 'Todas las sesiones fueron cerradas' };
  }

  // ─── Gestión de la cuenta ───────────────────────────────────────────────────

  /** Cambia la contraseña y revoca todas las sesiones abiertas. */
  async changePassword(
    userUuid: string,
    input: ChangePasswordInput,
  ): Promise<SuccessResponse> {
    const user = await this.findActiveUser(userUuid);

    if (
      !user.passwordHash ||
      !(await bcrypt.compare(input.currentPassword, user.passwordHash))
    ) {
      throw new BadRequestException('La contraseña actual no es correcta');
    }
    if (input.currentPassword === input.newPassword) {
      throw new BadRequestException(
        'La nueva contraseña debe ser distinta a la actual',
      );
    }

    user.passwordHash = await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS);
    await this.userRepo.save(user);
    await this.logoutAll(userUuid);

    return {
      status: 'ok',
      message: 'Contraseña actualizada, vuelve a iniciar sesión',
    };
  }

  /** Sesiones activas del usuario, para mostrar sus dispositivos conectados. */
  async findActiveSessions(userUuid: string): Promise<UserSession[]> {
    const user = await this.findActiveUser(userUuid);
    return this.sessionRepo.find({
      where: { userId: user.id, status: SessionStatus.ACTIVE },
      order: { lastUsedAt: 'DESC' },
    });
  }

  /** Revoca una sesión concreta del usuario autenticado. */
  async revokeSessionByUuid(
    userUuid: string,
    sessionUuid: string,
  ): Promise<SuccessResponse> {
    const user = await this.findActiveUser(userUuid);
    const session = await this.sessionRepo.findOne({
      where: { uuid: sessionUuid, userId: user.id },
    });
    if (!session)
      throw new BadRequestException(`Sesión ${sessionUuid} no encontrada`);

    await this.revokeSession(session, SessionStatus.REVOKED);
    return { status: 'ok', uuid: sessionUuid, message: 'Sesión revocada' };
  }

  // ─── Helpers internos ───────────────────────────────────────────────────────

  /** Crea una sesión nueva y emite el par de tokens. */
  private async issueTokens(
    user: User,
    meta: SessionMetadata,
  ): Promise<AuthTokens> {
    const session = this.sessionRepo.create({
      uuid: uuidv4(),
      userId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      deviceName: meta.deviceName,
      status: SessionStatus.ACTIVE,
      expiresAt: new Date(Date.now() + this.refreshTtlMs()),
      lastUsedAt: new Date(),
    });
    const saved = await this.sessionRepo.save(session);

    return this.signAndPersist(saved, user);
  }

  /** Renueva los tokens de una sesión existente, sustituyendo el hash guardado. */
  private async rotateSession(
    session: UserSession,
    user: User,
    meta: SessionMetadata,
  ): Promise<AuthTokens> {
    session.lastUsedAt = new Date();
    session.expiresAt = new Date(Date.now() + this.refreshTtlMs());
    if (meta.ipAddress) session.ipAddress = meta.ipAddress;
    if (meta.userAgent) session.userAgent = meta.userAgent;

    return this.signAndPersist(session, user);
  }

  /** Firma ambos tokens y guarda el hash del refresh en la sesión. */
  private async signAndPersist(
    session: UserSession,
    user: User,
  ): Promise<AuthTokens> {
    const accessToken = this.generateAccessToken(user);
    const refreshToken = this.generateRefreshToken(user, session.uuid);

    session.refreshTokenHash = await bcrypt.hash(refreshToken, BCRYPT_ROUNDS);
    await this.sessionRepo.save(session);

    return {
      accessToken,
      refreshToken,
      expiresIn: Math.floor(
        ms(this.configService.jwt.accessExpiration as StringValue) / 1000,
      ),
      user,
    };
  }

  /** Access token: payload mínimo, sin datos sensibles ni permisos falsificables. */
  private generateAccessToken(user: User): string {
    return this.jwtService.sign(
      { sub: user.uuid, email: user.email },
      {
        secret: this.configService.jwt.secret,
        expiresIn: this.configService.jwt.accessExpiration as StringValue,
      },
    );
  }

  /** Refresh token: identifica al usuario y a la sesión concreta. */
  private generateRefreshToken(user: User, sessionUuid: string): string {
    return this.jwtService.sign(
      { sub: user.uuid, sid: sessionUuid },
      {
        secret: this.configService.jwt.refreshSecret,
        expiresIn: this.configService.jwt.refreshExpiration as StringValue,
      },
    );
  }

  private async revokeSession(
    session: UserSession,
    status: SessionStatus,
  ): Promise<void> {
    session.status = status;
    session.revokedAt = new Date();
    session.refreshTokenHash = undefined;
    await this.sessionRepo.save(session);
  }

  private async findActiveUser(uuid: string): Promise<User> {
    const user = await this.userRepo.findOne({ where: { uuid } });
    if (!user) throw new UnauthorizedException('Usuario no encontrado');
    return user;
  }

  /** Vida del refresh token en milisegundos, según configuración. */
  private refreshTtlMs(): number {
    return ms(this.configService.jwt.refreshExpiration as StringValue);
  }

  /** Vida del refresh token en milisegundos — usada por la capa HTTP para la cookie. */
  get refreshCookieMaxAge(): number {
    return this.refreshTtlMs();
  }
}
