import {
  createParamDecorator,
  ExecutionContext,
  InternalServerErrorException,
} from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';

import { TenantScope } from './tenant-scope';
import type { TenantRequest } from './tenant.guard';

/**
 * Inyecta el alcance de tiendas ya verificado por TenantGuard.
 *
 * Si el guard no se declaró, falla de inmediato y con un mensaje explícito.
 * Es deliberado: un alcance ausente que se resolviera como "todas las tiendas"
 * convertiría un olvido en una fuga de datos silenciosa.
 */
export const Tenant = createParamDecorator(
  (_data: unknown, context: ExecutionContext): TenantScope => {
    const ctx = GqlExecutionContext.create(context);
    const scope = ctx.getContext<{ req: TenantRequest }>().req.tenantScope;

    if (!scope) {
      throw new InternalServerErrorException(
        'Falta TenantGuard en este resolver: @Tenant() no puede resolver el alcance de tiendas',
      );
    }

    return scope;
  },
);
