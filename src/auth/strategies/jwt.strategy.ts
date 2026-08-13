import { Injectable, UnauthorizedException, Inject } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { ConfigType } from '@nestjs/config';
import config from '../../config';
import { UsersService } from '../../users/services/users.service';
import { UserStatus } from '../../utils/enums';

/** Payload firmado dentro del access token. */
export interface JwtPayload {
  /** uuid del usuario */
  sub: string;
  email: string;
  iat?: number;
  exp?: number;
}

/** Usuario validado que viaja en `req.user` tras pasar el guard. */
export interface ValidatedUser {
  uuid: string;
  email: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    @Inject(config.KEY) configService: ConfigType<typeof config>,
    private readonly usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.jwt.secret,
    });
  }

  /** Verifica que el usuario del token siga existiendo y esté activo. */
  async validate(payload: JwtPayload): Promise<ValidatedUser> {
    const user = await this.usersService.findByEmail(payload.email);

    if (!user || user.uuid !== payload.sub) {
      throw new UnauthorizedException('Usuario no encontrado');
    }
    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Usuario inactivo o suspendido');
    }

    return { uuid: user.uuid, email: user.email };
  }
}
