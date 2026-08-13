import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { ValidatedUser } from '../strategies/jwt.strategy';

/** Inyecta el usuario autenticado (`req.user`) en un resolver GraphQL. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ValidatedUser => {
    const ctx = GqlExecutionContext.create(context);
    return ctx.getContext<{ req: { user: ValidatedUser } }>().req.user;
  },
);
