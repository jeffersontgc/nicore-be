# 🔌 Referencia de la API

La API principal es **GraphQL** en `/graphql`. Existe además una superficie REST reducida en `/auth` y `/health`, documentada con Swagger en `/api/docs`.

## Convenciones

**El identificador público es siempre `uuid`.** El `id` numérico nunca sale del servidor.

**Los listados devuelven un tipo paginado** con esta forma:

```graphql
type ProductsPaginated {
  data: [Product!]!
  total: Int!
  currentPage: Int
  prevPage: Int
  nextPage: Int
  lastPage: Int
}
```

Argumentos de paginación: `page` (default 1), `take` (default 20), casi siempre `search`, más filtros propios del recurso.

**Toda mutación devuelve `SuccessResponse`:**

```graphql
type SuccessResponse {
  status: String!    # "ok"
  uuid: String       # identificador del recurso afectado
  message: String
}
```

**Los errores** siguen el formato estándar de Apollo, con mensajes en español:

```json
{ "errors": [{ "message": "Producto 3f2a… no encontrado", "extensions": { "code": "NOT_FOUND" } }] }
```

**Autenticación:** header `Authorization: Bearer <accessToken>`. Los resolvers protegidos llevan `@UseGuards(GqlAuthGuard)` — hoy, todos excepto `register`, `login`, `refreshToken` y `logout`.

**Profundidad máxima de consulta: 7 niveles** (`depthLimit(7)`). Consultas más profundas se rechazan antes de ejecutarse.

## Autenticación

Ver [auth.md](./auth.md) para el detalle. Resumen:

```graphql
mutation { register(input: RegisterInput!): AuthResponse! }
mutation { login(input: LoginInput!): AuthResponse! }
mutation { refreshToken: AccessTokenResponse! }
mutation { logout: SuccessResponse! }
mutation { logoutAll: SuccessResponse! }
mutation { changePassword(input: ChangePasswordInput!): SuccessResponse! }
mutation { revokeSession(uuid: String!): SuccessResponse! }
query    { mySessions: [UserSession!]! }
```

## Queries por módulo

| Módulo | Listados paginados | Búsqueda por uuid | Listados simples |
|---|---|---|---|
| users | `users` | `user`, `me` | `myTenants` |
| roles | — | `role` | `roles`, `permissions` |
| stores | `stores` | `store` | `businessTypes`, `storeBranches` |
| employees | `employees` | `employee` | `departments`, `positions` |
| products | `products` | `product` | `categories`, `brands`, `units`, `taxes`, `priceLists` |
| customers | `customers` | `customer` | `customerAddresses` |
| suppliers | `suppliers` | `supplier` | — |
| sales | `sales`, `salesOrders`, `salesQuotes` | `sale`, `salesOrder`, `salesQuote` | `paymentMethods` |
| cash-registers | `cashRegisters` | `cashRegister` | — |
| inventory | `inventoryBalances`, `inventoryMovements` | `inventoryAdjustment`, `stockTransfer`, `inventoryCount` | — |
| purchases | `purchases`, `purchaseOrders` | `purchase`, `purchaseOrder` | — |
| deliveries | `deliveries` | `delivery` | — |
| accounting | `journalEntries` | `journalEntry` | `accounts`, `financialAccounts` |
| expenses | `expenses` | `expense` | `expenseCategories` |
| commissions | `commissionEntries` | `commissionPlan` | `commissionPlans` |
| notifications | `myNotifications` | `notification` | — |
| audit | `auditLogs` | `auditLog` | — |
| attachments | `attachments` | `attachment` | — |

### Ejemplo

```graphql
query {
  products(page: 1, take: 20, search: "camisa", status: ACTIVE) {
    total
    lastPage
    data {
      uuid
      name
      productType
      category { uuid name }
      brand { uuid name }
    }
  }
}
```

```graphql
query {
  product(uuid: "3f2a1b8c-…") {
    uuid
    name
    description
    variants {
      uuid sku basePrice costPrice trackingType
      barcodes { barcode isPrimary label }
    }
  }
}
```

Resolver un código escaneado. Coincidencia exacta y acotada a la tienda: un
código de otra tienda devuelve "no encontrado". Ver [barcodes.md](./barcodes.md).

```graphql
query {
  variantByBarcode(barcode: "7411000011225") {
    uuid
    sku
    basePrice
    product { name }
    unit { name abbreviation decimalAllowed }
  }
}
```

## Endpoints REST

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| GET | `/` | — | Ping |
| GET | `/health` | — | Estado del servicio y la base de datos |
| POST | `/auth/register` | — | Registro |
| POST | `/auth/login` | — | Login |
| POST | `/auth/refresh` | cookie | Rota el access token |
| POST | `/auth/logout` | cookie | Cierra la sesión |
| POST | `/auth/logout-all` | Bearer | Cierra todas las sesiones |
| POST | `/auth/change-password` | Bearer | Cambia la contraseña |
| GET | `/auth/sessions` | Bearer | Sesiones activas |

## Qué no existe todavía

No hay mutaciones de dominio: crear una venta, mover inventario, registrar una compra, emitir una notificación. Las entidades y las lecturas están listas; la escritura es la siguiente fase.
