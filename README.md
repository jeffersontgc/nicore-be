# MyStore System — Backend

Backend multi-tenant para gestión de tiendas: punto de venta, inventario, compras, clientes, proveedores, empleados, contabilidad, citas y entregas.

Construido con **NestJS 11 + GraphQL (code-first) + TypeORM + PostgreSQL + Redis**, con autenticación JWT y WebSockets.

## Estado

| Área | Estado |
|---|---|
| Configuración, Docker, base de datos, migraciones | ✅ Completo |
| **Autenticación** (registro, login, refresh, sesiones, revocación) | ✅ Completo y probado |
| **134 entidades** con relaciones, enums e índices | ✅ Completo |
| Consultas de lectura por módulo (listados paginados, búsqueda por uuid) | ✅ Completo |
| WebSockets (gateway, autenticación, salas) | ✅ Operativo |
| Cola de trabajos BullMQ | ⚙️ Configurada, worker en esqueleto |
| **Lógica de negocio y mutaciones de dominio** | ⛔ Pendiente — siguiente fase |
| **Aislamiento multi-tenant** (autorización y filtrado por tienda) | ✅ Completo en los 19 módulos |
| **Planes, suscripciones y cobranza** | ✅ Implementado ([docs](./docs/plans-and-billing.md)) |
| Guard de roles y permisos | ⛔ Pendiente |

Esta primera fase deja el modelo de datos, la configuración y la autenticación sólidos para construir la lógica encima.

## Puesta en marcha

```bash
cp .env.example .env          # cambia los secretos JWT (mínimo 32 caracteres cada uno)
yarn install
docker compose up -d postgres redis
yarn migrations:run
yarn start:dev
```

| URL | Qué es |
|---|---|
| http://localhost:3000/health | Estado del servicio y de la base de datos |
| http://localhost:3000/graphql | Playground GraphQL (con `GRAPHQL_PLAYGROUND=1`) |
| http://localhost:3000/api/docs | Swagger de los endpoints REST |

Detalle completo en [docs/development.md](./docs/development.md).

## Estructura

```
src/
├── main.ts              Bootstrap: helmet, CORS, validación, filtros, Swagger
├── app.module.ts        Composición raíz
├── config/              Configuración tipada + validación Joi
├── database/            Conexión TypeORM y migraciones
├── common/filters/      Filtro global de excepciones
├── utils/               66 enums del dominio + SuccessResponse
├── auth/                Autenticación JWT (GraphQL + REST)
├── realtime/            Gateway socket.io
└── 19 módulos de dominio
```

Cada módulo de dominio tiene la misma forma:

```
<modulo>/
├── <modulo>.module.ts
├── dto/          *.input.ts · *.args.ts
├── entities/     *.entity.ts (TypeORM + @ObjectType)
├── models/       tipos de respuesta GraphQL
├── resolvers/    <modulo>.resolver.ts
└── services/     <modulo>.service.ts
```

Módulos: `users` · `roles` · `stores` · `employees` · `products` · `customers` · `suppliers` · `sales` · `cash-registers` · `inventory` · `purchases` · `deliveries` · `appointments` · `accounting` · `expenses` · `commissions` · `notifications` · `audit` · `attachments` · `exchange-rates` · `subscriptions` · `billing`

## Documentación

| Documento | Contenido |
|---|---|
| [docs/architecture.md](./docs/architecture.md) | Stack, organización y decisiones de diseño |
| [docs/standards.md](./docs/standards.md) | **Especificación normativa** para construir módulos |
| [docs/database.md](./docs/database.md) | Esquema, migraciones y convenciones de mapeo |
| [docs/entity-map.md](./docs/entity-map.md) | Mapa tabla → módulo → clase → archivo |
| [docs/auth.md](./docs/auth.md) | Autenticación, sesiones, guards y decoradores |
| [docs/exchange-rates.md](./docs/exchange-rates.md) | Monedas y tasas de cambio con histórico |
| [docs/multi-tenant.md](./docs/multi-tenant.md) | Aislamiento por tienda |
| [docs/plans-and-billing.md](./docs/plans-and-billing.md) | Planes, módulos por tipo de negocio y cobranza |
| [docs/modules.md](./docs/modules.md) | Qué contiene y expone cada módulo |
| [docs/api.md](./docs/api.md) | Referencia GraphQL y REST |
| [docs/realtime.md](./docs/realtime.md) | WebSockets: handshake, salas y eventos |
| [docs/development.md](./docs/development.md) | Comandos y flujo de trabajo |

## Prueba rápida

```graphql
mutation {
  register(input: {
    firstname: "Ana", lastname: "Pérez",
    email: "ana@tienda.com", password: "contrasena-segura"
  }) {
    accessToken
    user { uuid email }
  }
}
```

Con el `accessToken` en el header `Authorization: Bearer <token>`:

```graphql
query {
  me { uuid email firstname }
  mySessions { uuid deviceName ipAddress lastUsedAt }
  products(page: 1, take: 20) { total data { uuid name } }
}
```

## Convenciones

- El identificador público es siempre **`uuid`**; el `id` numérico nunca sale del servidor.
- Toda mutación devuelve **`SuccessResponse`** `{ status, uuid?, message? }`.
- Los listados devuelven **`<X>Paginated`** con `data`, `total`, `currentPage`, `prevPage`, `nextPage`, `lastPage`.
- Identificadores en inglés; comentarios, JSDoc y mensajes de error en español.
- El esquema se gestiona **solo con migraciones** (`synchronize: false`).
- Prettier: `singleQuote: true`, `trailingComma: 'all'`.
