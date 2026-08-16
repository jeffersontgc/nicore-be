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
│   ├── migrations/          Migraciones SQL versionadas
│   └── seeds/               Semillas que llevan credenciales (yarn seed:system)
├── common/
│   ├── filters/             Filtro global de excepciones (REST)
│   └── tenant/              Guard, decorador y alcance multi-tenant
├── utils/
│   ├── enums.ts             Los 67 enums del dominio + registerEnumType
│   └── models/success.ts    SuccessResponse — retorno universal de mutaciones
├── realtime/                Gateway socket.io
├── auth/                    Autenticación y guards (ver docs/auth.md)
└── <22 módulos de dominio>/ users, roles, stores, employees, products, customers,
                             suppliers, sales, cash-registers, inventory, purchases,
                             deliveries, accounting, expenses, commissions,
                             exchange-rates, subscriptions, billing, dashboards,
                             notifications, audit, attachments
```

`common/tenant/` es la pieza que sostiene el aislamiento: `TenantGuard` verifica
la tienda pedida contra la membresía del token y `@Tenant()` entrega el
`TenantScope` ya verificado al resolver. Está en `common/` y no en un módulo de
dominio porque lo usan todos. Ver [multi-tenant.md](./multi-tenant.md).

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

**Las entidades foráneas se registran en `forFeature`, no se importa el módulo dueño.** Con 141 entidades interconectadas, importar módulos entre sí produciría ciclos. Registrar la entidad ajena directamente da acceso al repositorio sin acoplar los módulos.

**Toda mutación devuelve `SuccessResponse`.** Forma estable `{ status, uuid?, message? }` en todo el API, en lugar de que cada mutación devuelva una forma distinta.

**El esquema se gestiona con migraciones, nunca con `synchronize`.** La migración inicial contiene el DDL completo del diagrama.

**La operación de tienda todavía no escribe.** Los servicios de ventas, inventario, compras, caja y demás módulos operativos contienen solo consultas de lectura (`findAll` paginado, `findOne`): sus entidades, relaciones y configuración están completas, y las mutaciones se construyen encima junto al frontend.

No es que no haya lógica de negocio en el proyecto — `auth`, `subscriptions`, `billing`, `exchange-rates` y `dashboards` están implementados de extremo a extremo. Lo que falta es la escritura del punto de venta.

## Módulos transversales

- **ThrottlerModule** — tres perfiles (`default` 100/min, `auth` 30/15min, `strict` 15/15min). Activos solo en producción; se aplican explícitamente por controller, no como guard global.
- **EventEmitterModule** — eventos de dominio con comodines (`sale.*`) para desacoplar módulos.
- **BullModule** — cola `notifications` sobre Redis, con reintentos exponenciales.
- **RealtimeGateway** — socket.io con autenticación JWT en el handshake y salas por tienda, sucursal y usuario.
