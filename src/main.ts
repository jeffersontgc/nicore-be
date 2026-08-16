import { NestFactory, HttpAdapterHost } from '@nestjs/core';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { json, urlencoded } from 'express';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });

  // ── 1. Límite de tamaño del body — Anti-DoS ────────────────────────────────
  app.use(json({ limit: '1mb' }));
  app.use(urlencoded({ limit: '1mb', extended: true }));

  // ── 2. Cookie parser (refresh token httpOnly) ──────────────────────────────
  app.use(cookieParser());

  // ── 3. Helmet — Anti-XSS / Anti-Clickjacking ───────────────────────────────
  app.use(
    helmet({
      frameguard: { action: 'deny' },
      noSniff: true,
      hsts:
        process.env.NODE_ENV === 'production'
          ? { maxAge: 31536000, includeSubDomains: true, preload: true }
          : false,
      contentSecurityPolicy:
        process.env.NODE_ENV === 'production'
          ? {
              directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'", "'unsafe-inline'"],
                imgSrc: ["'self'", 'data:', 'https:'],
                connectSrc: ["'self'"],
                fontSrc: ["'self'"],
                objectSrc: ["'none'"],
                frameAncestors: ["'none'"],
              },
            }
          : false,
      hidePoweredBy: true,
    }),
  );

  // ── 4. CORS estricto ────────────────────────────────────────────────────────
  const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:3001')
    .split(',')
    .map((o) => o.trim());

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin || process.env.NODE_ENV !== 'production')
        return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      callback(new Error(`CORS: origen no permitido → ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400,
  });

  // ── 5. Validación global de DTOs ────────────────────────────────────────────
  //
  // El `exceptionFactory` no es un adorno. Sin él, NestJS lanza la excepción
  // con el mensaje genérico "Bad Request Exception" y deja el texto útil —"El
  // código solo admite letras, números y guiones"— dentro de `response.message`.
  // En REST eso da igual porque el cuerpo del error lo lleva todo, pero en
  // GraphQL el cliente lee `errors[0].message`, así que **cada validación de
  // toda la API llegaba al usuario como "Bad Request Exception"**: un formulario
  // que rechaza sin decir por qué.
  //
  // Aquí los mensajes se juntan en el propio mensaje de la excepción, que es lo
  // que sí viaja. El detalle por campo sigue disponible en `originalError`.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors: ValidationError[]) => {
        const flatten = (list: ValidationError[]): string[] =>
          list.flatMap((error) => [
            ...Object.values(error.constraints ?? {}),
            ...flatten(error.children ?? []),
          ]);

        const messages = flatten(errors);
        return new BadRequestException(
          messages.length > 0 ? messages.join('. ') : 'Datos inválidos',
        );
      },
    }),
  );

  // ── 6. Filtro global de excepciones (capa REST) ────────────────────────────
  app.useGlobalFilters(new AllExceptionsFilter(app.get(HttpAdapterHost)));

  // ── 7. Apagado ordenado: cierra conexiones a DB y Redis antes de salir ─────
  app.enableShutdownHooks();

  // ── 8. Swagger — Solo en desarrollo ────────────────────────────────────────
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('MyStore System API')
      .setDescription(
        'Documentación técnica de los endpoints REST de MyStore System',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
