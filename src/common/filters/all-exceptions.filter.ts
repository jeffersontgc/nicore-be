import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { Request, Response } from 'express';

/**
 * Filtro global de excepciones para la capa REST.
 * Normaliza la respuesta de error y evita filtrar detalles internos al cliente.
 * Las excepciones de GraphQL se dejan pasar: Apollo ya las formatea.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    // Las excepciones de GraphQL las formatea Apollo; aquí solo se tratan HTTP.
    if (host.getType<string>() !== 'http') throw exception;

    const { httpAdapter } = this.httpAdapterHost;
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException
        ? exception.getResponse()
        : 'Error interno del servidor';

    const path = String(httpAdapter.getRequestUrl(request));

    // Solo los errores 5xx se registran: los 4xx son fallos del cliente.
    if (status >= Number(HttpStatus.INTERNAL_SERVER_ERROR)) {
      this.logger.error(
        `${request.method} ${path}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    httpAdapter.reply(
      ctx.getResponse<Response>(),
      {
        statusCode: status,
        timestamp: new Date().toISOString(),
        path,
        message,
      },
      status,
    );
  }
}
