import { Injectable, UnauthorizedException, Inject } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { ConfigType } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import config from '../../config';
import { UserTenant } from '../../users/entities/user-tenant.entity';
import { UserStatus, UserTenantStatus, RoleScope } from '../../utils/enums';

/** Payload firmado dentro del access token. */
export interface JwtPayload {
  /** uuid del usuario */
  sub: string;
  email: string;
  /** uuid de la membresía (`users_tenants`) con la que opera la sesión */
  tid: string;
  /**
   * Sesión en modo restringido: la tienda está suspendida y este token solo
   * alcanza la pantalla de suspensión y la exportación del histórico.
   */
  rst?: boolean;
  iat?: number;
  exp?: number;
}

/** Membresía activa de la sesión, con su rol. */
export interface ValidatedTenant {
  id: number;
  uuid: string;
  isOwner: boolean;
  roleCode: string;
  roleName: string;
  /** `SYSTEM` para el personal de plataforma; `STORE` para el resto. */
  roleScope: RoleScope;
}

/** Usuario validado que viaja en `req.user` tras pasar el guard. */
export interface ValidatedUser {
  id: number;
  uuid: string;
  email: string;
  tenant: ValidatedTenant;
  /** true si la sesión es de una tienda suspendida (acceso restringido). */
  isRestricted: boolean;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    @Inject(config.KEY) configService: ConfigType<typeof config>,
    @InjectRepository(UserTenant)
    private readonly userTenantRepo: Repository<UserTenant>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.jwt.secret,
    });
  }

  /**
   * Carga la membresía con la que se firmó el token.
   *
   * La pertenencia se comprueba dentro del `where`, no con una condición
   * aparte: si el usuario no tiene esa membresía activa, la consulta no
   * devuelve nada y la petición muere aquí. Al ser parte de cargar al usuario,
   * no hay forma de olvidar la verificación en un resolver.
   *
   * Con la misma consulta se recupera el usuario y su rol, que quedan
   * disponibles en todos los resolvers vía `@CurrentUser()`.
   */
  async validate(payload: JwtPayload): Promise<ValidatedUser> {
    const tenant = await this.userTenantRepo.findOne({
      where: {
        uuid: payload.tid,
        status: UserTenantStatus.ACTIVE,
        user: { uuid: payload.sub },
      },
      relations: { user: true, role: true },
    });

    if (!tenant) {
      throw new UnauthorizedException('Sesión sin membresía válida');
    }
    if (tenant.user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Usuario inactivo o suspendido');
    }

    return {
      id: tenant.user.id,
      uuid: tenant.user.uuid,
      email: tenant.user.email,
      isRestricted: payload.rst === true,
      tenant: {
        id: tenant.id,
        uuid: tenant.uuid,
        isOwner: tenant.isOwner,
        roleCode: tenant.role.code,
        roleName: tenant.role.name,
        roleScope: tenant.role.scope,
      },
    };
  }
}
