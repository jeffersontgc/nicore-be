# MyStore System — Backend

Backend multi-tenant para gestión de tiendas: punto de venta, inventario, compras, clientes, proveedores, empleados, contabilidad, citas y entregas.

Construido con **NestJS 11 + GraphQL (code-first) + TypeORM + PostgreSQL + Redis**, con autenticación JWT y WebSockets.

## Estado

| Área | Estado |
|---|---|
| Configuración, Docker, base de datos, migraciones | ✅ Completo |
| **Autenticación** (registro, dos puertas de login, refresh, sesiones, revocación) | ✅ Completo y probado |
| **141 entidades** con relaciones, enums e índices | ✅ Completo |
| Consultas de lectura por módulo (listados paginados, búsqueda por uuid) | ✅ Completo |
| **Aislamiento multi-tenant** (autorización y filtrado por tienda) | ✅ Completo en los módulos de dominio |
| **Planes, suscripciones y cobranza** | ✅ Implementado ([docs](./docs/plans-and-billing.md)) |
| **Panel del console** (cartera, cobranza, mora, crecimiento) | ✅ Implementado y verificado |
| **Monedas y tasas de cambio** con histórico | ✅ Implementado |
| WebSockets (gateway, autenticación, salas) | ✅ Operativo, sin emisores todavía |
| Cola de trabajos BullMQ | ⚙️ Configurada, worker en esqueleto |
| **Mutaciones de la operación de tienda** (venta, caja, inventario, compras, fiado) | ⛔ Pendiente — siguiente fase |
| Alta de tiendas y generación de cargos del período | ⛔ Pendiente |
| Panel de tienda | ⛔ Pendiente |
| Guard de roles y permisos | ⛔ Pendiente |

El modelo de datos, la configuración, la autenticación y el aislamiento están sólidos; lo que falta es la escritura del punto de venta, que se construye junto al frontend.

Las reglas de negocio de lo que falta ya están fijadas por escrito para no rediscutirlas al implementar: [cash-register.md](./docs/cash-register.md), [sales-history.md](./docs/sales-history.md), [taxes.md](./docs/taxes.md), [barcodes.md](./docs/barcodes.md) y [store-credit.md](./docs/store-credit.md).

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
├── common/              Filtro global de excepciones + guard y alcance multi-tenant
├── utils/               67 enums del dominio + SuccessResponse
├── auth/                Autenticación JWT y guards (GraphQL + REST)
├── realtime/            Gateway socket.io
└── 22 módulos de dominio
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

Módulos: `users` · `roles` · `stores` · `employees` · `products` · `customers` · `suppliers` · `sales` · `cash-registers` · `inventory` · `purchases` · `deliveries` · `accounting` · `expenses` · `commissions` · `exchange-rates` · `subscriptions` · `billing` · `dashboards` · `notifications` · `audit` · `attachments`

`dashboards` es la única excepción a esa forma: no tiene `entities/` porque no gobierna ninguna tabla — son agregaciones sobre las de otros módulos, resueltas con SQL directo.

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
| [docs/dashboards.md](./docs/dashboards.md) | Paneles: módulo sin entidades, zona horaria y agregaciones |
| [docs/cash-register.md](./docs/cash-register.md) | Caja: qué entra y qué no, arqueo por turno y corte del día |
| [docs/sales-history.md](./docs/sales-history.md) | Historial del dueño y las reglas que dan números mal si se ignoran |
| [docs/taxes.md](./docs/taxes.md) | IVA: interruptor por tienda, precio inclusivo, exentos y gravados |
| [docs/barcodes.md](./docs/barcodes.md) | Códigos de barras: varios por variante y el escaneo |
| [docs/store-credit.md](./docs/store-credit.md) | Fiado: cuenta por tienda, límites y abonos (diseño, sin implementar) |
| [docs/modules.md](./docs/modules.md) | Qué contiene y expone cada módulo |
| [docs/api.md](./docs/api.md) | Referencia GraphQL y REST |
| [docs/realtime.md](./docs/realtime.md) | WebSockets: handshake, salas y eventos |
| [docs/environment.md](./docs/environment.md) | Variables de entorno y cómo se consumen |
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
