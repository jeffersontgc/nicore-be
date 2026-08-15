import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';

import type { ValidatedUser } from '../strategies/jwt.strategy';

/**
 * Restringe una operación al dueño de la tienda.
 *
 * Se usa en lo que administra la cuenta —dar de alta vendedores, por ejemplo—,
 * donde no basta con pertenecer a la tienda: un vendedor no debe poder crear
 * otros vendedores.
 *
 * Va después de GqlAuthGuard:
 *
 *   @UseGuards(GqlAuthGuard, TenantGuard, StoreOwnerGuard)
 */
@Injectable()
export class StoreOwnerGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const ctx = GqlExecutionContext.create(context);
    const user = ctx.getContext<{ req: { user?: ValidatedUser } }>().req.user;

    if (!user?.tenant?.isOwner) {
      throw new ForbiddenException(
        'Solo el propietario de la tienda puede realizar esta operación',
      );
    }

    return true;
  }
}
