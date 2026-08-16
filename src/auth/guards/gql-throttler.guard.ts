import { ExecutionContext, Injectable } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * `ThrottlerGuard` para resolvers de GraphQL.
 *
 * El guard de serie saca la petición con `context.switchToHttp()`, que en una
 * ejecución de GraphQL devuelve un objeto vacío: sin `req` no hay IP, y sin IP
 * el contador es el mismo para todo el mundo. El efecto es peor que no tener
 * límite, porque parece que sí lo hay.
 *
 * Aquí la petición se saca del contexto de GraphQL, que es donde vive.
 */
@Injectable()
export class GqlThrottlerGuard extends ThrottlerGuard {
  getRequestResponse(context: ExecutionContext): {
    req: Record<string, unknown>;
    res: Record<string, unknown>;
  } {
    const ctx = GqlExecutionContext.create(context).getContext<{
      req: Record<string, unknown>;
      res: Record<string, unknown>;
    }>();

    return { req: ctx.req, res: ctx.res };
  }
}
