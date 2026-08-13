import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { GqlExecutionContext } from '@nestjs/graphql';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { ALLOW_SUSPENDED_KEY } from '../decorators/allow-suspended.decorator';
import type { ValidatedUser } from '../strategies/jwt.strategy';

/**
 * Guard JWT para resolvers GraphQL.
 *
 * Además de autenticar, corta las sesiones restringidas —las de una tienda
 * suspendida por falta de pago— salvo en los handlers marcados con
 * `@AllowSuspended()`.
 *
 * La decisión es fallar cerrado: un resolver nuevo queda bloqueado para esas
 * sesiones sin que nadie tenga que acordarse de nada. Si la restricción
 * dependiera de marcar lo prohibido en vez de lo permitido, el primer olvido
 * dejaría operar a un cliente suspendido.
 */
@Injectable()
export class GqlAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  getRequest(context: ExecutionContext): Request {
    const ctx = GqlExecutionContext.create(context);
    return ctx.getContext<{ req: Request }>().req;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    await super.canActivate(context);

    const user = this.getRequest(context).user as ValidatedUser | undefined;

    if (user?.isRestricted) {
      const permitido = this.reflector.getAllAndOverride<boolean>(
        ALLOW_SUSPENDED_KEY,
        [context.getHandler(), context.getClass()],
      );

      if (!permitido) {
        throw new ForbiddenException(
          'Tu cuenta está suspendida por falta de pago. Contacta a tu asesor para regularizarla.',
        );
      }
    }

    return true;
  }
}
