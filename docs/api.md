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

**Autenticación:** header `Authorization: Bearer <accessToken>`. Los resolvers protegidos llevan `@UseGuards(GqlAuthGuard)` — hoy, todos excepto `register`, `signIn`, `signInConsole`, `refreshToken` y `logout`.

**Alcance:** los resolvers de datos de tienda llevan además `TenantGuard` a nivel de clase y aceptan `storeUuid`. El guard verifica que esa tienda sea de la membresía del token **antes** de que la consulta llegue al servicio; si no lo es, responde 403. Ver [multi-tenant.md](./multi-tenant.md).

Los resolvers de plataforma (`billing`, y el del console en `dashboards`) llevan `PlatformAdminGuard` en vez de `TenantGuard`: exigen un rol de alcance `SYSTEM`. `dashboards` tiene los dos lados — el del console con `PlatformAdminGuard` y los reportes de tienda con `TenantGuard` + `StoreOwnerGuard`.

**Profundidad máxima de consulta: 7 niveles** (`depthLimit(7)`). Consultas más profundas se rechazan antes de ejecutarse.

## Autenticación

Ver [auth.md](./auth.md) para el detalle. Resumen:

```graphql
mutation { register(input: RegisterInput!): AuthResponse! }
mutation { signIn(input: LoginInput!): AuthResponse! }         # tienda   (rol STORE)
mutation { signInConsole(input: LoginInput!): AuthResponse! }  # console  (rol SYSTEM)
mutation { refreshToken: AccessTokenResponse! }
mutation { logout: SuccessResponse! }
mutation { logoutAll: SuccessResponse! }
mutation { changePassword(input: ChangePasswordInput!): SuccessResponse! }
mutation { revokeSession(uuid: String!): SuccessResponse! }
query    { mySessions: [UserSession!]! }
query    { mySuspension: SuspensionDetail }   # única query que responde una sesión restringida
```

**Son dos puertas y no una bandera** porque son dos aplicaciones en dos puertos, y cada una pide la suya: sin el filtro por alcance del rol, un dueño de tienda que entrara al console recibiría un token válido y solo fallaría más tarde, consulta por consulta.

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
| exchange-rates | `exchangeRates` | — | `currencies`, `exchangeRate`, `convertCurrency` |
| subscriptions | — | — | `mySubscription`, `myEnabledModules`, `myLimits`, `plans`, `modules` |
| notifications | `myNotifications` | `notification` | — |
| audit | `auditLogs` | `auditLog` | — |
| attachments | `attachments` | `attachment` | — |

`products` expone además `variantByBarcode(barcode)`, que resuelve el escaneo. Ver [barcodes.md](./barcodes.md).

### Punto de venta

Detrás de `GqlAuthGuard` + `TenantGuard`. **Sin `StoreOwnerGuard`**: cobrar y abrir caja es lo que hace el vendedor, y exigir al dueño dejaría la tienda sin vender la mitad del día. Lo único reservado al dueño es el retiro de efectivo, que lo comprueba el servicio.

| Operación | Qué hace |
|---|---|
| `myCashSession(storeUuid, branchUuid)` | El turno abierto de quien pregunta, o `null`. Es lo que el punto de venta usa para decidir si deja vender |
| `cashSessionSummary(storeUuid, sessionUuid)` | El arqueo: la gaveta y, aparte, lo que no está en ella |
| `cashMovements(storeUuid, sessionUuid)` | El libro de la gaveta, en orden de ocurrencia. Incluye `CLOSING` |
| `cashSessions(storeUuid, branchUuid, status, from, to)` | Historial de turnos. `from`/`to` se comparan contra la **apertura** |
| `openCashSession` | Abre el turno contando el fondo |
| `registerCashMovement` | Retiro (solo dueño) o ingreso de cambio. Motivo obligatorio |
| `closeCashSession` | Cierra con el conteo físico. El esperado lo calcula el servidor |
| `createSale` | Cobra: venta, líneas, impuestos, pagos, inventario, caja y fiado en **una transacción** |
| `parkSale` | Guarda la venta sin cobrarla (`DRAFT`). No toca inventario, ni caja, ni fiado |
| `discardParkedSale` | Borra una pausada. Nunca movió nada |
| `cancelSale` | Anula una venta **del turno abierto**: devuelve mercadería, efectivo y crédito |

Cinco cosas de estas operaciones que no son evidentes:

- **`createSale` devuelve `SaleReceipt`, no `SuccessResponse`.** Es la única excepción del backend, y está pensada: al cobrar hay que imprimir el ticket y decir el vuelto, y una segunda consulta en ese momento es la peor que se puede pedir.
- **Los totales los calcula el servidor.** El cliente manda qué se vendió y cómo se pagó; el precio, el impuesto y el descuento se resuelven en `CheckoutService`. Si el total llegara hecho, esas reglas vivirían en dos sitios.
- **Sin caja abierta no se vende.** `createSale` exige turno antes de calcular nada.
- **Pasarse del límite de crédito no bloquea, pero exige `overLimitApproved`**, para que quede la huella de que alguien lo autorizó.
- **Anular solo alcanza al turno abierto.** Deshacer una venta de ayer es una devolución, que es otro documento.

### Reportes de la tienda

Detrás de `GqlAuthGuard` + `TenantGuard` + **`StoreOwnerGuard`**: pertenecer a la tienda no basta para ver la utilidad del negocio, quién vendió cuánto o a quién se le debe.

| Query | Argumentos | Devuelve |
|---|---|---|
| `storeReportSummary` | `storeUuid!`, `branchUuid`, `from`, `to` | Vendido, cobrado, fiado, utilidad, gastos, resultado y la serie diaria |
| `storeSalesBreakdown` | ídem | Por forma de pago, sucursal, persona, hora y día de la semana |
| `storeProductPerformance` | ídem + `limit` | Los que más facturan, más salen y más dejan; por categoría; cuántos no se vendieron |
| `storeInventoryReport` | `storeUuid!`, `branchUuid`, `staleDays`, `limit` | Valor de existencias, stock bajo y lo que no rota |
| `storeCreditReport` | rango + `limit` | Saldo, mora por antigüedad y quién debe más |
| `storeCashReport` | rango | Turnos con su diferencia, y el neto por cajero |
| `storeExpensesReport` | rango + `limit` | Gastos por categoría y compras por proveedor |
| `storeSalesTrend` | `storeUuid!`, `branchUuid`, `months` | Serie mensual sin huecos |

Tres cosas de estas consultas que no son evidentes:

- **`storeUuid` es obligatorio**, a diferencia del resto del API. Todo lo que agrupa por fecha convierte a `stores.timezone`, y con varias tiendas no hay una sola zona que aplicar.
- **Sin `from`/`to` se usa el mes en curso**, y el período resuelto vuelve en `period { from to timezone currencyCode taxEnabled }` para que la pantalla sepa qué está pintando.
- **El rango tiene tope de 366 días.** Más allá, `BadRequestException`: la serie diaria genera una fila por día.

`storeInventoryReport` no acepta fechas: no hay histórico de saldos por fecha en el modelo. El detalle, en [dashboards.md](./dashboards.md).

### Queries de plataforma

Detrás de `GqlAuthGuard` + `PlatformAdminGuard`, solo para personal de Nicore:

| Módulo | Operaciones |
|---|---|
| billing | `overdueStores`, `platformCharges`, `platformPayments` (paginados), `storeCharges(storeUuid)`, `platformCharge(uuid)`, `collectionSummary(dateFrom, dateTo)` |
| dashboards | `consoleOverview`, `consolePortfolio`, `consoleCollections`, `consoleGrowth`, `consoleTrialsEnding` — los reportes de tienda del mismo módulo van con `TenantGuard`, no con este |
| stores | `platformStores` (paginado, con filtros), `platformStore(uuid)`, `createStore` |
| subscriptions | `platformModules`, `platformBusinessTypes` |
| users | `platformUsers` (paginado) |
| audit | `platformAuditLogs` (paginado, con filtros), `platformAuditLog(uuid)`, `auditEntityTypes`, `auditActions` |

### El listado de tiendas del console

`platformStores` es la consulta del módulo de tiendas del console. Devuelve
`PlatformStoreRow`, un modelo propio y no la entidad `Store`, porque lo que el
superadministrador mira no es una tienda: es una tienda **con su plan, su
estado de cobro, su deuda vencida y cuántas sucursales tiene**. Devolver la
entidad obligaría a pedir cuatro relaciones por fila.

Filtros, todos opcionales y combinables:

| Argumento | Para |
|---|---|
| `search` | Nombre, razón social y **correo del dueño** — que es lo único que el cliente sabe decir cuando llama |
| `status` | Estado operativo de la tienda |
| `subscriptionStatus` | Estado comercial: de aquí salen mora y trials |
| `planCode` | `TRIAL`, `BASIC`, `FULL` |
| `businessTypeUuid` | Giro del negocio |

`take` tiene techo de 100. Sin él, un `take: 100000` obliga a materializar la
tabla entera y basta una petición para tumbar el panel.

Se resuelve en **una sola consulta**: los joins van por índice y las dos
subconsultas laterales —sucursales y saldo vencido— se agrupan sin multiplicar
filas. Unir ambas con `JOIN` directo inflaría el conteo y el saldo.

## Mutaciones

Además de las de autenticación, existen cuatro:

| Mutación | Módulo | Guard | Qué hace |
|---|---|---|---|
| `updateMyProfile` | users | `GqlAuthGuard` | Datos del propio usuario |
| `createSeller` | users | + `TenantGuard`, `StoreOwnerGuard` | Alta de vendedor con su ficha de empleado, en una transacción |
| `registerExchangeRate` | exchange-rates | `GqlAuthGuard` | Registra o corrige una tasa. Idempotente por par, fecha y fuente |
| `registerPlatformPayment` | billing | + `PlatformAdminGuard` | Cobro de plataforma. Admite parciales y reactiva al saldar |
| `createStore` | stores | + `PlatformAdminGuard` | Alta completa de una tienda, en una transacción |
| `generatePlatformCharges` | billing | + `PlatformAdminGuard` | Emite los cargos del período. Admite ensayo |
| `suspendStore` | billing | + `PlatformAdminGuard` | Suspende por falta de pago. Manual |
| `reactivateStore` | billing | + `PlatformAdminGuard` | Levanta una suspensión a mano |
| `cancelPlatformCharge` | billing | + `PlatformAdminGuard` | Anula un cargo emitido por error |
| `refreshOverdueStatuses` | billing | + `PlatformAdminGuard` | Pone al día los estados de mora |
| `setBusinessTypeModules` | subscriptions | + `PlatformAdminGuard` | Reemplaza la plantilla de un giro |
| `setModuleActive` | subscriptions | + `PlatformAdminGuard` | Retira un módulo de las altas nuevas |
| `setBusinessTypeActive` | subscriptions | + `PlatformAdminGuard` | Retira un giro de las altas nuevas |
| `createPlatformUser` | users | + `PlatformAdminGuard` | Alta de personal de Nicore |
| `setPlatformUserActive` | users | + `PlatformAdminGuard` | Da o quita acceso al console |

`createStore` crea **seis cosas de una vez**: la cuenta del dueño, su membresía
`OWNER`, la tienda, su sucursal principal, la fila de ajustes y la suscripción
con el plan y el precio pactado; y precarga los módulos del giro.

Además de los datos, el alta fija tres cosas que no se pueden dejar al valor
por defecto de la columna:

| Qué | Por qué |
|---|---|
| `currency_code` = `NIO` | La columna trae `USD` del diagrama original: una tienda de Managua arrancaba facturando en dólares |
| `fiscal_country_code` = `NI` | Es nullable y nadie la llenaba |
| `current_period_start` / `_end` | El período mensual del primer cargo. Sin él, la generación de cargos no tiene qué cobrar |

El período **solo se abre si la suscripción arranca cobrando**. En prueba no hay
nada que facturar, y abrirlo haría que se le emitiera un cargo a quien todavía
no ha empezado a pagar. Se calcula en la zona horaria de Nicore —es su propia
cobranza— y resuelve los meses cortos: del 31 de enero al 28 de febrero, no al
31.

`taxEnabled`, `allowCreditSales` y `defaultCreditLimit` se aceptan en el alta
porque se pactan en la visita. Si no vienen, quedan apagados, que es lo que
corresponde a la mayoría de los giros (ver [taxes.md](./taxes.md)).

Va en una sola transacción porque una tienda sin sucursal no puede abrir caja y
una sin suscripción no aparece en cobranza: si el alta se partiera y fallara a
mitad, quedaría una cuenta que el cliente ve pero no puede usar, y nadie se
entera hasta que llama.

Los módulos se **copian** de la plantilla del giro, no se referencian: si mañana
se le añade un módulo a la plantilla de "ferretería", las ferreterías ya
vendidas no deberían estrenarlo solas.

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
| POST | `/auth/sign-in` | — | Inicio de sesión de una tienda |
| POST | `/auth/sign-in-console` | — | Inicio de sesión del console |
| POST | `/auth/refresh` | cookie | Rota el access token |
| POST | `/auth/logout` | cookie | Cierra la sesión |
| POST | `/auth/logout-all` | Bearer | Cierra todas las sesiones |
| POST | `/auth/change-password` | Bearer | Cambia la contraseña |
| GET | `/auth/sessions` | Bearer | Sesiones activas |

## Qué no existe todavía

**Ninguna mutación de la operación de tienda**: crear una venta, abrir o cerrar caja, mover inventario, registrar una compra, fiar o abonar, emitir una notificación. Las entidades y las lecturas están listas; la escritura se construye junto al frontend.

Del lado de plataforma:

- **No hay mutaciones para cambiar de plan, encender módulos ni ajustar topes**: siguen haciéndose por base de datos. `createStore` cubre el alta y `billing` el cobro; lo que falta es el ajuste del contrato a mitad de camino.
- **La generación de cargos se dispara a mano.** `generatePlatformCharges` existe pero nadie la llama sola; el día que el volumen lo pida, es una tarea de BullMQ que invoque lo mismo.

### Los catálogos de plataforma

`platformBusinessTypes` devuelve cada giro con **todos** los módulos marcando
cuáles trae la plantilla, no solo los incluidos: la pantalla es una lista de
casillas y con solo los incluidos habría que cruzar dos consultas en el cliente
para saber qué falta.

`setBusinessTypeModules` recibe **la lista completa**, no altas y bajas sueltas:
dos personas editando a la vez con operaciones incrementales dejan una plantilla
que no es la que ninguna quiso. Cambiarla **no afecta a las tiendas ya creadas**
—sus módulos se copiaron al darlas de alta— y los `is_core` van siempre, así que
no hace falta mandarlos.

Un módulo `is_core` no se puede apagar: dejaría tiendas sin usuarios ni
configuración.

### La auditoría

`platformAuditLogs` no se acota a una tienda, a diferencia de `auditLogs`: la
pregunta que responde es *"¿quién hizo esto?"* y quien la hace no sabe de
antemano a qué tienda mirar.

El listado devuelve lo que se lee de un vistazo —quién, qué, sobre qué tienda y
sucursal, desde qué IP— y el detalle añade el **rastro técnico**: `userAgent`,
`requestId` y `metadata`. Van solo en el detalle porque una columna de cadenas
de navegador no se lee; `requestId` es lo que permite cruzar la acción con las
líneas del log del servidor.

Filtra por texto, acción, **actor** —persona, sistema, API o tarea—, tabla,
tienda y rango de fechas. `auditActions` y `auditEntityTypes` devuelven lo que
de verdad hay en el registro, no el enum entero: este tiene veinticuatro valores
y ofrecerlos todos llena el desplegable de opciones que devuelven cero.

**La tabla estaba y nadie la llenaba.** `AuditWriterService` es lo que faltaba:
registra las acciones de plataforma —suspender, reactivar, anular un cargo, dar
de alta una tienda, cambiar una plantilla— dentro de la transacción de quien
llama. En una operación de dinero el rastro y el hecho tienen que cuadrar: un
pago registrado cuya auditoría falló deja un cobro que nadie sabe quién hizo.

Fuera de transacción no tumba la operación: se anota el fallo en el log del
servidor y se sigue. Perder una línea de auditoría es malo; perder la suspensión
que el superadministrador acaba de decidir, peor.

El origen de la petición —IP, navegador, `x-request-id`— lo aporta el decorador
`@ReqInfo()`. Va como decorador de parámetro y no como servicio con scope de
petición porque eso volvería request-scoped a todo el que lo inyecte, y con él a
sus dependencias.

### El ciclo de cobranza

```
generatePlatformCharges  →  platformCharges  →  registerPlatformPayment
        (emite el mes)        (quién debe)          (se cobró)
                                   ↓                     ↓
                             overdueStores  →  suspendStore   reactiva sola al saldar
```

`generatePlatformCharges` entra a las suscripciones que ya cumplieron su período
—o que nunca tuvieron uno— y a los **trials vencidos**, que con la corrida pasan
a `ACTIVE` con su primer cargo: si la prueba termina y nadie emite nada, la
tienda se queda gratis sin que nadie lo note. Quedan fuera las suspendidas y las
canceladas: a quien está bloqueado no se le sigue emitiendo deuda encima.

Es **idempotente**: `uq_platform_charges_periodo` es único sobre
`(store_id, period_start, period_end)`, así que correrla dos veces el mismo día
no duplica nada. Con `dryRun: true` calcula y devuelve el resumen sin escribir,
que es como conviene mirarla antes de crear deuda a nombre de clientes reales.

Una suscripción sin precio —ni pactado ni de lista— **se salta y se informa**,
en vez de emitir un cargo en cero que nadie iría a cobrar.

**`refreshOverdueStatuses` es el proceso que el resto del módulo daba por hecho.**
Los listados calculan la mora por fecha, pero `platform_charges.status` y
`store_subscriptions.status` son datos guardados que no se mueven al pasar el
vencimiento: sin él, el panel —que cuenta estados— y la lista de mora —que
cuenta fechas— dicen cosas distintas, y se desfasan en ambos sentidos. Es
idempotente y también devuelve a `ACTIVE` lo que dejó de estar vencido.

`suspendStore` es manual a propósito y exige motivo, porque **el dueño lo lee**:
es lo único que ve en su pantalla de bloqueo. `reactivateStore` existe para el
error humano —cobrar ya reactiva solo— y no perdona la deuda: si la tienda sigue
debiendo queda en `OVERDUE`, no en `ACTIVE`, o desaparecería de la mora sin
haber pagado.

Tampoco hay guard de roles y permisos: el alcance responde "de qué negocio son estos datos", pero no todavía "qué puede hacer esta persona dentro de su negocio".
