# 🏛️ Arquitectura

## Stack

| Capa | Tecnología |
|---|---|
| Framework | NestJS 11 sobre Express 5 |
| API principal | GraphQL **code-first** con Apollo Server 5 (`@nestjs/graphql`, `@nestjs/apollo`) |
| API secundaria | REST documentado con Swagger (solo `/auth` y `/health`) |
| Base de datos | PostgreSQL 16 + TypeORM |
| Caché / colas | Redis 7 vía BullMQ (`@nestjs/bullmq`) |
| Tiempo real | socket.io (`@nestjs/websockets`) |
| Autenticación | JWT de dos tokens con Passport (`passport-jwt`) |
| Validación | class-validator + `ValidationPipe` global |
| Configuración | `@nestjs/config` con validación Joi |
| Contenedores | Docker multi-stage + docker-compose |

## Flujo de una petición GraphQL

```
Cliente
  │  Authorization: Bearer <access token>
  ▼
Helmet · CORS · body limit          (main.ts)
  ▼
ApolloDriver  ──  depthLimit(7)     (app.module.ts)
  ▼
GqlAuthGuard  ──  JwtStrategy.validate() revalida al usuario en BD
  ▼
ValidationPipe  ── whitelist + forbidNonWhitelisted + transform
  ▼
Resolver  ──►  Service  ──►  Repository (TypeORM)  ──►  PostgreSQL
                  │
                  ├──►  BullMQ (Redis)      trabajos en segundo plano
                  └──►  EventEmitter2       eventos entre módulos
```

## Organización

El código se organiza **por funcionalidad**, no por capa técnica: cada módulo es autocontenido y expone solo lo que otros necesitan.

```
src/
├── main.ts                  Bootstrap: seguridad, pipes, filtros, Swagger, shutdown hooks
├── app.module.ts            Composición raíz: config, GraphQL, throttler, BullMQ, módulos
├── app.controller.ts        Health check (/ y /health)
├── config/index.ts          Configuración tipada (registerAs)
├── database/
│   ├── database.module.ts   Conexión TypeORM
│   └── migrations/          Migraciones SQL versionadas
├── common/filters/          Filtro global de excepciones (REST)
├── utils/
│   ├── enums.ts             Los 66 enums del dominio + registerEnumType
│   └── models/success.ts    SuccessResponse — retorno universal de mutaciones
├── realtime/                Gateway socket.io
├── auth/                    Autenticación (ver docs/auth.md)
└── <19 módulos de dominio>/ users, roles, stores, employees, products, customers,
                             sales, cash-registers, inventory, suppliers, purchases,
                             commissions, accounting, expenses, appointments,
                             attachments, notifications, audit, deliveries
```

Cada módulo de dominio sigue exactamente la misma estructura, descrita en [standards.md](./standards.md):

```
<modulo>/
├── <modulo>.module.ts
├── dto/          *.input.ts (mutaciones) · *.args.ts (queries)
├── entities/     *.entity.ts — TypeORM + @ObjectType en la misma clase
├── models/       tipos de respuesta GraphQL (paginación)
├── resolvers/    <modulo>.resolver.ts
└── services/     <modulo>.service.ts
```

## Decisiones de diseño

**La entidad es el tipo GraphQL.** Cada clase lleva `@Entity` y `@ObjectType` juntos, con `@Field` o `@HideField` por columna. Evita duplicar un DTO espejo por cada entidad; lo que no debe salir a la API se marca explícitamente con `@HideField()`.

**`uuid` es el identificador público; `id` nunca sale.** El `id` numérico (`bigint`) es interno y va oculto. Esto evita exponer volumetría del negocio y hace imposible enumerar recursos.

**Sin naming strategy: cada columna declara su nombre.** `@Column({ name: 'store_id' })`. Es más verboso pero el mapeo entre entidad y tabla queda explícito y no depende de una convención implícita que rompa al renombrar.

**Las entidades foráneas se registran en `forFeature`, no se importa el módulo dueño.** Con ~134 entidades interconectadas, importar módulos entre sí produciría ciclos. Registrar la entidad ajena directamente da acceso al repositorio sin acoplar los módulos.

**Toda mutación devuelve `SuccessResponse`.** Forma estable `{ status, uuid?, message? }` en todo el API, en lugar de que cada mutación devuelva una forma distinta.

**El esquema se gestiona con migraciones, nunca con `synchronize`.** La migración inicial contiene el DDL completo del diagrama.

**Sin lógica de negocio todavía.** Por diseño de esta primera fase, los servicios de los módulos de dominio contienen solo consultas de lectura (`findAll` paginado, `findOne`). Las entidades, relaciones y configuración están completas; la lógica se construye encima.

## Módulos transversales

- **ThrottlerModule** — tres perfiles (`default` 100/min, `auth` 30/15min, `strict` 15/15min). Activos solo en producción; se aplican explícitamente por controller, no como guard global.
- **EventEmitterModule** — eventos de dominio con comodines (`sale.*`) para desacoplar módulos.
- **BullModule** — cola `notifications` sobre Redis, con reintentos exponenciales.
- **RealtimeGateway** — socket.io con autenticación JWT en el handshake y salas por tienda, sucursal y usuario.
