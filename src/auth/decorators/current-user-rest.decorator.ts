import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { ValidatedUser } from '../strategies/jwt.strategy';

/** Inyecta el usuario autenticado (`req.user`) en un controller REST. */
export const CurrentUserRest = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ValidatedUser => {
    return context.switchToHttp().getRequest<{ user: ValidatedUser }>().user;
  },
);
