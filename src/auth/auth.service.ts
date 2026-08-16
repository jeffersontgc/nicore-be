import {
  Injectable,
  Inject,
  UnauthorizedException,
  ForbiddenException,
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
import { UserTenant } from '../users/entities/user-tenant.entity';
import { UsersService } from '../users/services/users.service';
import { SuspensionService } from './suspension.service';
import {
  UserStatus,
  SessionStatus,
  UserTenantStatus,
  RoleScope,
} from '../utils/enums';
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
  /** uuid de la membresía con la que se abrió la sesión */
  tid: string;
}

/** Coste de bcrypt. 12 rondas es el mínimo recomendado hoy. */
const BCRYPT_ROUNDS = 12;

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(UserSession)
    private readonly sessionRepo: Repository<UserSession>,
    @InjectRepository(UserTenant)
    private readonly userTenantRepo: Repository<UserTenant>,
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
    private readonly suspensionService: SuspensionService,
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
    // Quien se registra por su cuenta recibe siempre el rol OWNER, de alcance
    // STORE: el personal de plataforma no se da de alta por aquí.
    const tenant = await this.resolveTenant(user, RoleScope.STORE);
    return this.issueTokens(user, tenant, meta);
  }

  /**
   * Inicio de sesión de una tienda: dueño o vendedor.
   *
   * Rechaza al personal de plataforma. No es solo cosmético: aunque un rol
   * `SYSTEM` no abriría ninguna tienda —`buildScope` le devolvería una lista
   * vacía— dejarlo entrar produce una sesión que carga pantallas sin datos y
   * parece un fallo del sistema. Y sobre todo, mantiene la frontera explícita:
   * la plataforma se administra desde el console, no desde una tienda.
   */
  async signIn(
    input: LoginInput,
    meta: SessionMetadata = {},
  ): Promise<AuthTokens> {
    const user = await this.verifyCredentials(input);

    // La sesión se abre sobre una membresía concreta: es lo que determina el
    // rol y las tiendas visibles durante toda su vida.
    const tenant = await this.resolveTenant(
      user,
      RoleScope.STORE,
      input.tenantUuid,
    );

    // Si la tienda está suspendida, esto rechaza al empleado y marca la sesión
    // del dueño como restringida.
    const suspension = await this.suspensionService.check(
      tenant.id,
      tenant.isOwner,
    );

    return this.completeSignIn(
      user,
      tenant,
      input,
      meta,
      suspension.isRestricted,
    );
  }

  /**
   * Inicio de sesión del console: personal de Nicore.
   *
   * Exige una membresía de alcance `SYSTEM`. No comprueba suspensión: la
   * suspensión es de tiendas que no pagaron, y quien cobra no se suspende a sí
   * mismo.
   */
  async signInConsole(
    input: LoginInput,
    meta: SessionMetadata = {},
  ): Promise<AuthTokens> {
    const user = await this.verifyCredentials(input);
    const tenant = await this.resolveTenant(
      user,
      RoleScope.SYSTEM,
      input.tenantUuid,
    );

    return this.completeSignIn(user, tenant, input, meta, false);
  }

  /**
   * Valida correo y contraseña.
   * El mensaje de error es genérico a propósito: no revela si el correo existe.
   */
  private async verifyCredentials(input: LoginInput): Promise<User> {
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
    return user;
  }

  /** Marca el último acceso y emite el par de tokens. */
  private async completeSignIn(
    user: User,
    tenant: UserTenant,
    input: LoginInput,
    meta: SessionMetadata,
    isRestricted: boolean,
  ): Promise<AuthTokens> {
    user.lastLoginAt = new Date();
    await this.userRepo.save(user);

    return this.issueTokens(
      user,
      tenant,
      { ...meta, deviceName: input.deviceName ?? meta.deviceName },
      isRestricted,
    );
  }

  /**
   * Elige la membresía con la que se abre la sesión, dentro del alcance que
   * corresponde a la puerta por la que entró.
   *
   * Si el cliente indicó una, tiene que ser suya, estar activa y ser del
   * alcance pedido. Si no, se usa la primera activa de ese alcance — lo
   * habitual, ya que quien se registra por su cuenta tiene exactamente una.
   *
   * El filtro por alcance importa incluso con una sola membresía: sin él, un
   * dueño de tienda que llegue al console recibiría un token perfectamente
   * válido y solo fallaría más tarde, consulta por consulta, contra
   * `PlatformAdminGuard`.
   *
   * La comprobación va **después** de validar la contraseña. Antes sería una
   * fuga: cualquiera podría averiguar qué correos son de plataforma probándolos
   * en el console. Después no lo es — ya demostró que la cuenta es suya.
   */
  private async resolveTenant(
    user: User,
    scope: RoleScope,
    tenantUuid?: string,
  ): Promise<UserTenant> {
    const tenant = await this.userTenantRepo.findOne({
      where: {
        userId: user.id,
        status: UserTenantStatus.ACTIVE,
        role: { scope },
        ...(tenantUuid && { uuid: tenantUuid }),
      },
      relations: { role: true },
      order: { createdAt: 'ASC' },
    });

    if (!tenant) {
      if (tenantUuid) {
        throw new ForbiddenException('No tienes acceso a esta cuenta');
      }
      throw new ForbiddenException(
        scope === RoleScope.SYSTEM
          ? 'Esta cuenta no es de personal de plataforma'
          : 'El usuario no tiene ninguna tienda activa',
      );
    }
    return tenant;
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

    // La membresía se revalida en cada rotación: si se suspendió mientras la
    // sesión seguía viva, el token nuevo no debe emitirse.
    const tenant = await this.userTenantRepo.findOne({
      where: {
        uuid: payload.tid,
        userId: user.id,
        status: UserTenantStatus.ACTIVE,
      },
    });
    if (!tenant) {
      await this.revokeSession(session, SessionStatus.REVOKED);
      throw new UnauthorizedException(
        'La cuenta asociada a la sesión ya no está activa',
      );
    }

    return this.rotateSession(session, user, tenant, meta);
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
    tenant: UserTenant,
    meta: SessionMetadata,
    isRestricted = false,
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

    return this.signAndPersist(saved, user, tenant, isRestricted);
  }

  /** Renueva los tokens de una sesión existente, sustituyendo el hash guardado. */
  private async rotateSession(
    session: UserSession,
    user: User,
    tenant: UserTenant,
    meta: SessionMetadata,
  ): Promise<AuthTokens> {
    session.lastUsedAt = new Date();
    session.expiresAt = new Date(Date.now() + this.refreshTtlMs());
    if (meta.ipAddress) session.ipAddress = meta.ipAddress;
    if (meta.userAgent) session.userAgent = meta.userAgent;

    // La suspensión se reevalúa en cada rotación: una tienda que se suspendió
    // (o que pagó) durante la vida de la sesión debe notarlo sin volver a
    // iniciar sesión.
    const suspension = await this.suspensionService.check(
      tenant.id,
      tenant.isOwner,
    );

    return this.signAndPersist(session, user, tenant, suspension.isRestricted);
  }

  /** Firma ambos tokens y guarda el hash del refresh en la sesión. */
  private async signAndPersist(
    session: UserSession,
    user: User,
    tenant: UserTenant,
    isRestricted: boolean,
  ): Promise<AuthTokens> {
    const accessToken = this.generateAccessToken(user, tenant, isRestricted);
    const refreshToken = this.generateRefreshToken(user, session.uuid, tenant);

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

  /**
   * Access token: usuario, correo y la membresía de la sesión.
   *
   * El `tid` no otorga permisos por sí mismo — JwtStrategy vuelve a cargar esa
   * membresía en cada petición y rechaza la que ya no esté activa. Va en el
   * token solo para saber cuál de las membresías del usuario está en uso.
   */
  private generateAccessToken(
    user: User,
    tenant: UserTenant,
    isRestricted: boolean,
  ): string {
    return this.jwtService.sign(
      {
        sub: user.uuid,
        email: user.email,
        tid: tenant.uuid,
        ...(isRestricted && { rst: true }),
      },
      {
        secret: this.configService.jwt.secret,
        expiresIn: this.configService.jwt.accessExpiration as StringValue,
      },
    );
  }

  /** Refresh token: identifica al usuario, la sesión y su membresía. */
  private generateRefreshToken(
    user: User,
    sessionUuid: string,
    tenant: UserTenant,
  ): string {
    return this.jwtService.sign(
      { sub: user.uuid, sid: sessionUuid, tid: tenant.uuid },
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
