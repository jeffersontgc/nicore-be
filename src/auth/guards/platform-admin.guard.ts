import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';

import { RoleScope } from '../../utils/enums';
import type { ValidatedUser } from '../strategies/jwt.strategy';

/**
 * Restringe un resolver al personal de plataforma: superadministrador,
 * vendedores y cobradores, es decir, quienes tienen un rol de alcance
 * `SYSTEM`.
 *
 * Se usa en la administración comercial —cartera, mora, cobros—, que opera
 * sobre todas las tiendas a la vez y por tanto no pasa por el aislamiento
 * multi-tenant. Va siempre después de GqlAuthGuard:
 *
 *   @UseGuards(GqlAuthGuard, PlatformAdminGuard)
 *
 * Es un guard aparte y no una excepción dentro de TenantGuard a propósito: un
 * `if (esSuperadmin) return todo` metido en el aislamiento es la condición que
 * un día falla abierta y expone todos los negocios de golpe.
 */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const ctx = GqlExecutionContext.create(context);
    const user = ctx.getContext<{ req: { user?: ValidatedUser } }>().req.user;

    if (user?.tenant?.roleScope !== RoleScope.SYSTEM) {
      throw new ForbiddenException(
        'Esta operación es exclusiva del personal de plataforma',
      );
    }

    return true;
  }
}
