import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { Request } from 'express';

/** De dónde vino la petición que provocó una acción auditable. */
export interface RequestInfo {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
}

/**
 * Extrae el origen de la petición para el registro de auditoría.
 *
 * Va como decorador de parámetro y no como servicio con scope de petición
 * porque eso último volvería request-scoped a todo el que lo inyecte —billing,
 * stores, catálogos— y con él a sus dependencias. Aquí el dato se pide donde
 * hace falta y no contagia nada.
 *
 * `x-request-id` lo pone habitualmente el proxy de delante; si no viene, el
 * campo queda vacío y no se inventa uno: un identificador que no existe en el
 * log del servidor no sirve para cruzar nada.
 */
export const ReqInfo = createParamDecorator(
  (_data: unknown, context: ExecutionContext): RequestInfo => {
    const ctx = GqlExecutionContext.create(context);
    const req = ctx.getContext<{ req?: Request }>().req;
    if (!req) return {};

    const header = (name: string): string | undefined => {
      const value = req.headers?.[name];
      return Array.isArray(value) ? value[0] : value;
    };

    return {
      // `req.ip` ya respeta `trust proxy` si está configurado; el encabezado es
      // el respaldo para cuando no lo está.
      ipAddress: req.ip ?? header('x-forwarded-for'),
      userAgent: header('user-agent'),
      requestId: header('x-request-id'),
    };
  },
);
