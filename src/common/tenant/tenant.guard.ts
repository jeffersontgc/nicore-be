import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';

import { TenantAccessService } from './tenant-access.service';
import type { TenantScope } from './tenant-scope';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';

/**
 * Resuelve el alcance de tiendas de la petición y lo deja en `req.tenantScope`.
 *
 * Debe declararse siempre después de GqlAuthGuard, que es quien pone en la
 * petición al usuario y su membresía:
 *
 *   @UseGuards(GqlAuthGuard, TenantGuard)
 *
 * Aquí ocurre la autorización de la tienda: si el cliente mandó un `storeUuid`
 * que no abre su membresía, la petición se rechaza antes de llegar al
 * servicio, que recibe un alcance ya verificado y solo tiene que aplicarlo.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private readonly tenantAccess: TenantAccessService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const ctx = GqlExecutionContext.create(context);
    const req = ctx.getContext<{ req: TenantRequest }>().req;

    const user = req.user;
    if (!user) {
      throw new UnauthorizedException('Petición sin usuario autenticado');
    }

    req.tenantScope = await this.tenantAccess.buildScope(
      user.id,
      user.tenant.id,
      extractUuidArg(ctx.getArgs<Record<string, unknown>>(), 'storeUuid'),
    );

    return true;
  }
}

/** Petición con lo que añaden los guards de autenticación y de tenant. */
export interface TenantRequest {
  user?: ValidatedUser;
  tenantScope?: TenantScope;
}

/**
 * Busca un uuid en los argumentos, tanto suelto como dentro de un `input`, que
 * son las dos formas en que los reciben los resolvers (queries y mutaciones).
 */
function extractUuidArg(
  args: Record<string, unknown>,
  name: string,
): string | undefined {
  const direct = args[name];
  if (typeof direct === 'string') return direct;

  const input = args.input;
  if (input && typeof input === 'object') {
    const nested = (input as Record<string, unknown>)[name];
    if (typeof nested === 'string') return nested;
  }

  return undefined;
}
