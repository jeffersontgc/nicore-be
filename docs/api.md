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
| users | `storeUsersView` | `me`, `myTenants` | — |
| roles | — | `role` | `roles`, `permissions` |
| stores | `stores` | `store` | `businessTypes`, `storeBranches` |
| employees | `employees`, `employeeDirectory`, `attendanceView`, `leavesView` | `employee`, `employeeProfile` | `departments`, `positions`, `departmentsView`, `positionsView`, `leaveTypesView` |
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
| commissions | `commissionEntries`, `commissionEntriesView` | `commissionPlan` | `commissionPlans`, `commissionOverview`, `commissionPlansView`, `commissionAssignments`, `commissionSettlements` |
| exchange-rates | `exchangeRates` | — | `currencies`, `exchangeRate`, `convertCurrency` |
| subscriptions | — | — | `mySubscription`, `myEnabledModules`, `myLimits`, `plans`, `modules` |
| notifications | `myNotifications` | `notification` | — |
| audit | `auditLogs` | `auditLog` | — |
| attachments | `attachments` | `attachment` | — |

`products` expone además `variantByBarcode(barcode)`, que resuelve el escaneo. Ver [barcodes.md](./barcodes.md).

### Catálogo

Lectura con `GqlAuthGuard` + `TenantGuard`; **escritura con `StoreOwnerGuard` encima**: el vendedor consulta precios, no los cambia.

| Operación | Qué hace |
|---|---|
| `catalogProducts(storeUuid, branchUuid, search, categoryUuid, status, lowStock)` | La tabla del catálogo. Una consulta con las agregaciones hechas: variantes, rango de precio, existencia y códigos |
| `variantStock(storeUuid, productUuid)` | Existencia de cada variante, sucursal por sucursal |
| `createProduct` | Producto + variantes + códigos + impuestos + existencia inicial, en **una transacción**. Exige al menos una variante |
| `updateProduct` | Nombre, categoría, marca y estado. Archivarlo archiva sus variantes |
| `createProductVariant` / `updateProductVariant` | Precio, costo, SKU y unidad. Cambiar precio o costo deja histórico |
| `addProductBarcode` / `removeProductBarcode` / `setPrimaryBarcode` | Los códigos de una variante. Uno solo puede ser el principal |
| `createCategory` / `updateCategory` / `createUnit` / `createBrand` / `createTax` | Las listas de las que cuelga un producto |

Dos cosas que no son evidentes:

- **El SKU lo puede generar el servidor** a partir del nombre si no llega en la entrada, con sufijo numérico para no chocar. La pantalla del alta manda igual el que enseña: un SKU va impreso en la etiqueta, y que se guarde uno distinto del que se leyó es la clase de sorpresa que hace desconfiar del sistema.
- **La cadena vacía en `categoryUuid` significa "quitarla"**, y es distinto de no mandar el campo, que significa "dejala como está". Sin esa diferencia no hay forma de desclasificar un producto.

### Contabilidad

**Toda la lectura lleva `StoreOwnerGuard`, no solo la escritura.** Es la excepción a la regla del resto de los módulos, y es a propósito: un vendedor necesita el catálogo y el inventario para atender, pero el estado de resultados dice cuánto gana el negocio y cuánto se lleva cada gasto. Enseñarlo a todo el personal es una decisión que el dueño no tomó.

| Operación | Qué hace |
|---|---|
| `accountingOverview` | Si está activa, en qué período, cuántas operaciones faltan por contabilizar y si el libro cuadra |
| `accountingPending` | Lo que falta, por origen, con el importe y las fechas extremas |
| `journalView(...)` | El libro diario con once filtros. Cada asiento con su origen y sus `allowedActions` |
| `journalEntryDetail(uuid)` | El asiento con sus líneas y con quién va cada una |
| `ledgerView(accountUuid, from, to)` | El mayor de una cuenta, con el saldo corriendo desde el de apertura |
| `trialBalance(from, to)` | La balanza, con las **dos** parejas de columnas y `isBalanced` |
| `incomeStatement(from, to)` | Venta neta, costo, margen bruto y utilidad, contra el rango anterior |
| `balanceSheet(to)` | Activo, pasivo y patrimonio a una fecha, con `isBalanced` |
| `chartOfAccounts` / `accountingMappings` / `accountingPeriodsView` | El plan, los enlaces del motor y los períodos |
| `financialAccountsView` / `bankTransactionsView` / `bankReconciliationsView` | El mundo bancario |
| `activateAccounting` | Siembra plan, diarios y enlaces. **Idempotente** |
| `postAccountingEntries(from, to)` | El barrido. Devuelve el detalle por origen |
| `createJournalEntry` … `reverseJournalEntry` | Los asientos a mano |
| `closeAccountingPeriod` / `reopenAccountingPeriod` / `lockAccountingPeriod` | El ciclo del período |
| `saveAccount` / `setAccountingMapping` | El plan y a dónde contabiliza el motor |
| `saveFinancialAccount` … `cancelBankReconciliation` | Banco y conciliación |

Seis cosas que no son evidentes:

- **`postAccountingEntries` devuelve una tabla, no un "listo".** Cada origen corre en su propia transacción: si los ajustes de inventario fallan porque a un artículo le falta el costo, las cuatrocientas ventas ya contabilizadas no se caen con ellos. Hay que poder ver cuál falló.
- **Es idempotente por un índice único parcial** sobre `(store_id, source_type, source_id)`, no por una comprobación previa: entre comprobar y escribir cabe otra petición, y el resultado sería el balance al doble.
- **Ningún asiento se escribe descuadrado.** Se comparan cargos y abonos en céntimos enteros antes de insertar, y el error nombra el documento.
- **`hasPending` viaja con los dos estados financieros.** Presentar una utilidad con doscientas ventas fuera del libro y no decirlo es enseñar un número falso con cara de exacto.
- **`allowedActions` viaja con cada asiento y con cada período.** Con la regla duplicada en el navegador, un día la pantalla ofrece "anular" en un asiento contabilizado.
- **Revertir deja el original en `POSTED`.** Los dos asientos se quedan en el balance y suman cero; que está revertido se sabe por `reversed_entry_id`. Marcarlo `REVERSED` haría que los informes —que solo cuentan lo `POSTED`— lo quitaran dos veces.

Detalle completo en [accounting.md](./accounting.md).

### Comisiones

**Toda la lectura lleva `StoreOwnerGuard`.** El listado dice lo que gana cada
persona del equipo, y eso no es asunto del mostrador.

| Operación | Qué hace |
|---|---|
| `commissionOverview(from, to)` | Lo devengado, autorizado, pagado y lo que se debe, con una fila por persona. Trae `unaccruedSaleCount` y `sellersWithoutPlan` |
| `commissionEntriesView(...)` | Las comisiones con **trece filtros**. Cada una con la venta de la que salió, la regla, y qué proporción estaba cobrada |
| `commissionPlansView(includeInactive)` | Los planes con sus reglas, cuánta gente los tiene y cuánto ha devengado cada regla |
| `commissionAssignments` / `commissionSettlements` | Quién tiene qué plan, y los documentos de pago |
| `accrueCommissions(from, to)` | El barrido. Devuelve el detalle por persona: creadas, ajustes, sin cambios e importe |
| `saveCommissionPlan` / `saveCommissionRule` / `deactivateCommissionRule` | El plan y sus reglas |
| `assignCommissionPlan` / `endCommissionAssignment` | A quién se le aplica y desde cuándo |
| `approveCommissions` / `unapproveCommissions` / `cancelCommissionEntry` | El juicio del dueño |
| `createCommissionSettlement` / `payCommissionSettlement` / `cancelCommissionSettlement` | El documento y el pago |

Seis cosas que no son evidentes:

- **La comisión se gana al cobrar.** `accrueCommissions` no calcula "la comisión de esta venta": calcula cuánto debería estar devengado según lo cobrado y escribe **la diferencia**. Volver a llamarlo sin cambios no escribe nada.
- **Nunca modifica una comisión existente.** Un abono nuevo añade una línea; una devolución añade un ajuste en negativo. El registro solo crece, así que una comisión ya aprobada no cambia de importe a espaldas de nadie.
- **Los porcentajes compiten, los montos fijos se suman.** Cada línea de la venta paga por un solo porcentaje, el más específico. Con "5 % en todo" y "8 % en ferretería", una llave paga 8 %, no 13 %.
- **`approveCommissions` aprueba todo lo pendiente del rango**, positivo y negativo. Aprobar lo que suma y dejar los descuentos para después sería elegir a conveniencia.
- **`unapproveCommissions` escribe el asiento contrario.** Aprobar contabiliza el gasto; devolver a pendiente sin revertirlo dejaba el gasto en los libros y al volver a aprobar se contabilizaba dos veces. El devengo no tiene documento de origen, así que el índice de idempotencia no lo cubre.
- **`payCommissionSettlement` en efectivo exige caja abierta** y registra un retiro. Sin eso, el arqueo cerraría con un faltante sin explicación. Una liquidación nunca queda negativa: lo que sobra pasa al período siguiente.

Detalle completo en [commissions.md](./commissions.md).

### Personal

**Toda la lectura lleva `StoreOwnerGuard`:** la ficha expone sueldos.

| Operación | Qué hace |
|---|---|
| `employeeDirectory(...)` | El directorio con **catorce filtros**. Cada fila con si está fichada, su contrato, sus horas del rango y su sueldo |
| `employeeProfile(employeeUuid, from, to)` | El expediente entero: contratos, sueldos, horario, papeles, permisos, jornadas e historial |
| `attendanceView(...)` | Las jornadas, con lo trabajado y lo extra calculados contra el horario |
| `leavesView(...)` | Los permisos, con `pendingCount`, `paidDayCount` y `unpaidDayCount` |
| `saveEmployee` / `setEmployeeStatus` | El alta y los cambios de situación |
| `employeeCheckIn` / `employeeCheckOut` / `adjustAttendance` | El reloj y sus correcciones |
| `requestEmployeeLeave` / `resolveEmployeeLeave` / `cancelEmployeeLeave` | El ciclo del permiso |
| `saveEmployeeContract` / `saveEmployeeCompensation` / `saveEmployeeSchedule` | Contrato, sueldo y horario |
| `saveEmployeeDocument` / `deleteEmployeeDocument` | Los papeles (hoy se guarda el enlace, no el archivo) |
| `saveDepartment` / `savePosition` / `saveLeaveType` | Los catálogos |

Cinco cosas que no son evidentes:

- **`setEmployeeStatus` a `TERMINATED` desactiva la cuenta de usuario enlazada**, y cierra contrato, plan de comisión y sucursales en la misma transacción. Alguien despedido con la cuenta activa puede entrar al punto de venta y vender.
- **`saveEmployee` no crea acceso al sistema.** El expediente y la cuenta son cosas distintas; para el alta con cuenta está `createSeller` en `users`.
- **Un solo turno abierto por persona**, garantizado por un índice único parcial. `employeeCheckIn` da **diez minutos de gracia** antes de marcar `LATE`.
- **Lo trabajado y lo extra se calculan en SQL** contra el horario, no en el cliente: son la base de un pago.
- **`pendingLeaveCount` no está acotado al rango**, a diferencia de `leavesView`. Un permiso pendiente casi siempre es del futuro, y el contador tiene que verlo aunque el rango termine hoy.

Detalle completo en [staff.md](./staff.md).

### Clientes y fiado

Lectura con `GqlAuthGuard` + `TenantGuard`. **Casi toda la escritura la hace cualquiera de la tienda**, y en particular **recibir un abono**: quien está en la caja cuando el cliente llega a pagar es quien tiene que poder registrarlo, y hacerlo esperar al dueño acaba con la plata en la gaveta y la anotación en un papel.

**Tres mutaciones llevan `StoreOwnerGuard`**, y las tres mueven dinero sin que nadie pague: `setCustomerCreditTerms` (a quién se le fía y hasta cuánto), `adjustCustomerCredit` (perdonar deuda) y `updateCustomer` (que puede bloquear al cliente en todo el punto de venta).

| Operación | Qué hace |
|---|---|
| `customerDirectory(... status, type, creditOnly, withDebtOnly)` | El directorio, **con los que deben arriba**. Devuelve `totalOwed` y `totalOverdue` de **todo el filtro** |
| `customerProfile(uuid)` | La ficha: saldo, disponible, vencido, `averageDaysToPay`, historial de compras y si la tienda permite fiar |
| `customerStatement(... from, to, openChargesOnly)` | El estado de cuenta con `openingBalance`, `signedAmount` y los días de atraso de cada fiado |
| `customerSales(... creditOnly)` | Sus compras, con lo que quedó fiado en cada una |
| `creditDebtors(... overdueOnly, branchUuid, minimumAgeDays)` | La cartera por cobrar, con `aging` en cinco tramos y lo cobrado en 30 días |
| `createCustomer` | Alta rápida: solo exige el nombre. Abre cuenta si se le va a fiar |
| `updateCustomer` | Cambios de ficha y estado |
| `setCustomerCreditTerms` | Si se le fía y hasta cuánto. Apagarlo **no borra la cuenta** |
| `registerCreditPayment` | El abono. En efectivo entra a la caja abierta |
| `adjustCustomerCredit` | Perdonar o corregir deuda. Exige motivo |
| `setCreditDueDate` | Cuándo se espera el pago de un fiado concreto, por fecha o por días |

Cuatro cosas que no son evidentes:

- **Sin forma de pago, el abono se asume en efectivo.** Es lo que pasa nueve de cada diez veces; tratarlo como "otro medio" dejaría el dinero fuera de la caja justo en el caso más común.
- **No se puede abonar de más.** Esta cuenta no lleva saldo a favor: un saldo negativo se leería como crédito disponible y acabaría fiándose contra dinero que no existe.
- **Se puede abonar en cualquier sucursal.** La cuenta es de la tienda; la sucursal solo dice dónde entró el dinero.
- **`customerProfile` y `customerAddresses` declaran `storeUuid` aunque no lo usen.** Lo lee `TenantGuard` de los argumentos, y un argumento que el esquema no conoce se rechaza con un 400 antes de llegar al guard.

### Compras

Lectura con `GqlAuthGuard` + `TenantGuard`. **Escritura con `StoreOwnerGuard`, salvo pedir y recibir**: armar la lista de lo que falta es trabajo del mostrador y el pedido no compromete plata; recibir lo hace quien está en la bodega cuando llega la camioneta, y esperar al dueño deja la entrada sin registrar toda la tarde.

| Operación | Qué hace |
|---|---|
| `purchasePayables(storeUuid)` | Lo que hay que pagar, **agrupado por proveedor**: al proveedor se le paga de una, no papel por papel |
| `purchaseOrdersView(... pendingOnly)` | Pedidos con lo pedido y lo recibido |
| `purchaseReceipts(... uninvoicedOnly)` | Entradas de mercadería. `uninvoicedOnly` es lo que hay que reclamarle al proveedor |
| `purchaseInvoices(... unpaidOnly, overdueOnly)` | Facturas con su vencimiento y `daysOverdue`. Devuelve también `pendingTotal` y `overdueTotal` de **todo el filtro** |
| `purchaseReturns` | Devoluciones al proveedor |
| `createPurchaseOrder` / `sendPurchaseOrder` / `confirmPurchaseOrder` / `closePurchaseOrder` / `cancelPurchaseOrder` | El ciclo del pedido |
| `receivePurchase` | Entra la mercadería, recalcula el costo promedio y avanza el pedido, en **una transacción** |
| `createPurchaseInvoice` | Crea la deuda. Admite pago inicial; en efectivo sale de la caja abierta. El IVA sale del catálogo (`taxUuids` por línea), con `supplierInvoiceDate` y `taxAdjustment` (±1,00); congela `vatCreditStatus` |
| `variantTaxDefaults(storeUuid, variantUuids)` | Impuestos activos de cada variante (máx. 200), para precargar la factura |
| `payPurchaseInvoice` | Abono total o parcial |
| `cancelPurchaseInvoice` | Solo sin pagos aplicados. Revierte el cargo, no la mercadería |
| `createPurchaseReturn` | Saca del inventario y baja la deuda por el total con IVA; genera asiento `PURCHASE_RETURN` |
| `vatCreditAnnex(storeUuid, year, month)` | Anexo «Crédito Fiscal IVA» (A-H) del mes, solo dueño. Módulo `fiscal-reports` |

Tres cosas que no son evidentes:

- **`daysOverdue` lo calcula el servidor**, no la pantalla: con el reloj del cliente mal puesto, una factura vencida se vería al día.
- **Sin `dueDate` explícito se calcula con el plazo del proveedor.** Es lo que ordena la lista de lo que hay que pagar esta semana; dejarlo vacío la deja sin orden.
- **El impuesto de la factura se manda tal como viene en el papel**, no se calcula. El proveedor redondea a su manera, y una factura que no cuadra al centavo con la suya es una discusión cada mes.

### Entregas

Lectura con `GqlAuthGuard` + `TenantGuard`. **Todo el recorrido lo maneja cualquiera de la tienda**: preparar, marcar la salida, entregar y cobrar contra entrega es el trabajo del día, y quien está en el mostrador o en la moto es quien tiene que poder registrarlo.

**`cancelDelivery` lleva `StoreOwnerGuard`** y va por su propia mutación aunque por dentro sea el mismo recorrido: es la única acción que tira una entrega a la basura sin que la mercadería llegue a ninguna parte. Metida dentro de `advanceDelivery` habría que comprobar el rol a mano mirando el estado pedido, y esa es la clase de comprobación que un día se olvida.

| Operación | Qué hace |
|---|---|
| `deliveriesBoard(...)` | La pizarra. Devuelve `openCount`, `overdueCount`, `unassignedCount` y `pendingToCollect` de **todo el filtro** |
| `deliveryDetail(uuid)` | Artículos, línea de tiempo con el tiempo de cada paso, y **`nextStatuses`** |
| `deliverySummary(...)` | Cómo va el reparto: atrasadas, entregadas hoy, tiempo medio, `failureRate`, `onTimeRate` y una fila por repartidor |
| `deliveryCouriers` / `deliveryCities` | Los catálogos de los filtros. El primero dice cuántas lleva cada uno |
| `createDelivery` | Desde una venta o sin ella. Con venta despacha lo que quede pendiente |
| `updateDelivery` | Corrige destino, fecha y notas. Se puede **incluso en ruta**: una llamada que redirige al repartidor es lo normal |
| `advanceDelivery` | Mueve el estado. El paso legal lo decide el servidor a partir del actual y del tipo |
| `assignDeliveryCourier` / `rescheduleDelivery` | Quién y cuándo. Las dos dejan fila en el historial |
| `collectDelivery` | El repartidor volvió con la plata. Registra el abono y marca la entrega |

**Los filtros de la pizarra son dieciséis**, y son muchos a propósito: la misma tabla contesta "qué despacho ahora", "qué lleva Pedro", "qué quedó atrasado", "qué falta cobrar" y "qué se entregó en agosto en Managua". Cinco ejes —estado, tipo, cobro, quién y cuándo— más seis atajos y cuatro órdenes.

Cuatro cosas que no son evidentes:

- **`statuses` es una lista, no un valor.** El trabajo del día son tres estados juntos —por preparar, listo y en ruta— y con un desplegable de uno habría que mirar la pantalla tres veces.
- **`dateField` elige sobre qué fecha filtra el rango.** "Lo prometido para esta semana" es `SCHEDULED`, "lo que salió esta semana" es `DELIVERED` y "lo que se pidió" es `CREATED`. Un solo campo de fecha obligaría a elegir una y perder las otras.
- **`minutesLate` lo calcula el servidor**, no la pantalla: con el reloj del cliente mal puesto, una entrega atrasada se vería a tiempo, y ese es el error que nadie detecta.
- **`nextStatuses` viaja con la ficha.** Con la regla duplicada en el navegador, un día la pantalla ofrece un botón que el servidor rechaza.

### Gastos

Lectura con `GqlAuthGuard` + `TenantGuard`. **Apuntar el gasto lo hace cualquiera de la tienda**: el recibo llega al mostrador y quien lo recibe lo tiene delante; hacerlo esperar al dueno termina con el papel en un cajon.

**Aprobar, pagar, cancelar y las categorias llevan `StoreOwnerGuard`.** Las tres primeras mueven plata o la autorizan; las categorias son el eje del reporte del mes, y que cada uno invente la suya lo convierte en una lista de sinonimos.

| Operacion | Que hace |
|---|---|
| `expensesView(...)` | La lista, con doce filtros. Devuelve `filteredTotal`, `filteredPaid`, `filteredOutstanding` y `filteredOverdue` de **todo el filtro** |
| `expenseDetail(uuid)` | Lineas, pagos -marcando cuales salieron de la gaveta- y **`allowedActions`** |
| `expenseSummary(... groupBy)` | En que se va la plata. Cinco agrupaciones y **el mismo rango del periodo anterior** para comparar |
| `expenseCategoriesView(... includeInactive)` | Las categorias con lo que se lleva cada una |
| `createExpense` | Apunta el gasto. Admite pago en el mismo acto, que lo aprueba de una. IVA por `taxUuids` de línea, fecha/RUC/nombre del emisor y `taxAdjustment` |
| `updateExpense` | Solo en borrador. Las lineas se reemplazan enteras |
| `approveExpense` | El visto bueno. Desde aqui el gasto ya cuenta |
| `payExpense` | Entero o en parte. En efectivo sale de la caja abierta |
| `cancelExpense` | Solo sin pagos, y con motivo |
| `saveExpenseCategory` | Crea o corrige. Se apagan, no se borran |

Cuatro cosas que no son evidentes:

- **`dateField` elige sobre que fecha filtra el rango.** El recibo del alquiler de agosto puede apuntarse en septiembre y vencer en octubre, y cada pregunta quiere una de las tres.
- **`minimumAmount` es el filtro con el que se busca a donde se va la plata**: veinte gastos de cien no son el problema, uno de cinco mil si.
- **`daysOverdue` lo calcula el servidor.** Con el reloj del cliente mal puesto, un gasto vencido se veria al dia.
- **`allowedActions` viaja con la ficha.** Con la regla duplicada en el navegador, un dia ofrece "cancelar" en un gasto que ya tiene plata entregada.

### Inventario

Lectura con `GqlAuthGuard` + `TenantGuard`: un vendedor necesita mirar si queda mercadería tanto como el dueño. **Escritura con `StoreOwnerGuard`**, salvo `receiveStockTransfer`.

| Operación | Qué hace |
|---|---|
| `inventoryStock(storeUuid, branchUuid, search, categoryUuid, lowStock, outOfStock)` | Existencias por variante y sucursal, con su valor. Devuelve también `totalValue` de **todo el filtro**, no de la página |
| `inventoryLedger(storeUuid, branchUuid, variantUuid, movementType, search, from, to)` | El libro, con el número del documento que originó cada asiento |
| `inventoryAdjustments` / `adjustmentLines` | Los conteos y sus líneas, con lo que decía el sistema y lo contado |
| `stockTransfers` / `transferLines` | Los traslados y sus líneas: pedido, enviado y recibido |
| `createInventoryAdjustment` | Registra el conteo y asienta la diferencia, en **una transacción** |
| `createStockTransfer` | Arma el traslado en borrador. No mueve nada |
| `shipStockTransfer` | Saca la mercadería del origen |
| `receiveStockTransfer` | Mete en el destino lo que llegó. Admite menos de lo enviado |
| `cancelStockTransfer` | En borrador no deshace nada; en tránsito devuelve al origen |
| `setStockLevels` | Mínimo y cantidad a pedir, **por sucursal** |

Tres cosas que no son evidentes:

- **El ajuste recibe lo contado, no la diferencia.** El servidor resta contra el saldo que bloquea. Ver [modules.md](./modules.md).
- **`lowStock` compara contra el mínimo de la variante si está fijado, y contra cinco si no.** Exigir el mínimo antes de que el filtro sirva lo dejaría apagado hasta configurar quinientas variantes.
- **`ADJUSTMENT` y `TRANSFER` son valores del enum `document_type`.** Se añadieron en la migración `1756200000000-InventoryDocuments` para poder numerar con `document_sequences`, que ya tenía resuelta la condición de carrera.

### Proveedores

Lectura con `GqlAuthGuard` + `TenantGuard`. **La agenda la escribe cualquiera de la tienda**: registrar al señor que trajo los huevos, apuntar el teléfono del vendedor o anotar a qué precio deja el quintal es trabajo del mostrador, y hacerlo esperar al dueño termina con el dato en un cuaderno. **`updateSupplier` sí lleva `StoreOwnerGuard`**, porque los dos campos que pesan —el límite de crédito y el estado— viven ahí; el resto de la ficha viaja con ellos por no partirla en dos formularios que la tienda tendría que aprender a distinguir.

| Operación | Qué hace |
|---|---|
| `supplierDirectory(... status, type, withDebtOnly, overdueOnly)` | El directorio, **ordenado por lo vencido**. Devuelve `totalOwed` y `totalOverdue` de **todo el filtro**, no de la página |
| `supplierProfile(uuid)` | La ficha: deuda, disponible, historial, `averageDaysToPay`, pedidos pendientes y entradas sin factura |
| `supplierContacts` / `supplierAddresses` | La agenda. El principal va primero |
| `supplierProducts(... branchUuid, preferredOnly)` | Qué surte, con **su costo contra el promedio nuestro**, la existencia actual y cuántos proveedores más lo traen |
| `supplierStatement(... from, to)` | El estado de cuenta con `openingBalance`, `closingBalance` y `signedAmount` por fila |
| `createSupplier` | Alta. Exige un nombre —de negocio o de persona— y genera el código del nombre |
| `updateSupplier` | Cambios de ficha, límite y estado |
| `addSupplierContact` / `removeSupplierContact` | El primero queda principal sin pedirlo; al quitar al principal, otro toma su lugar |
| `addSupplierAddress` / `removeSupplierAddress` | Con marcas de facturación y de despacho, que suelen ser sitios distintos |
| `linkSupplierProduct` / `unlinkSupplierProduct` | Vincular es un `upsert`: revincular corrige el precio |

Tres cosas que no son evidentes:

- **`signedAmount` lo pone el servidor.** Qué tipos suman y cuáles restan es una regla del negocio; repetirla en el navegador es la forma de que un día no coincidan.
- **Vaciar un campo se manda como `""`, no omitido.** El servicio lo guarda como `null`; con `undefined` TypeORM lo ignora y borrar un correo desde la pantalla no borraría nada.
- **`supplierProfile`, `supplierContacts` y `supplierAddresses` declaran `storeUuid` aunque no lo usen.** Lo lee `TenantGuard` de los argumentos, y un argumento que el esquema no conoce se rechaza con un 400 antes de llegar al guard.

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
| `cancelSale` | Anula una venta **del turno abierto**: devuelve mercadería, efectivo y crédito. Una factura solo se anula el mismo día |
| `posInvoicing(storeUuid, branchUuid)` | Si la sucursal puede ofrecer factura y, si no, el motivo (régimen, RUC, razón social o serie) |
| `saleDocument(storeUuid, uuid)` | El comprobante fiscal de una venta cobrada: emisor, cliente, líneas, gravado / exento / IVA, pagos, autorización. Sirve para imprimir y reimprimir. Una pausada da error |
| `returnableSale(storeUuid, saleNumber)` | La venta y sus líneas devolvibles, o `null`. Trae el tope por línea y por qué no se puede, si no se puede |
| `saleReturnsView(...)` | Historial de devoluciones, con los totales del filtro. Afinados: `cashOnly`, `againstDebtOnly` |
| `createSaleReturn` | Registra la nota de crédito: mercadería, deuda, gaveta y estado de la venta en **una transacción** |

Cinco cosas de estas operaciones que no son evidentes:

- **`createSale` devuelve `SaleReceipt`, no `SuccessResponse`.** Es la única excepción del backend, y está pensada: al cobrar hay que imprimir el ticket y decir el vuelto, y una segunda consulta en ese momento es la peor que se puede pedir.
- **`createSale` acepta `issueInvoice`, `customerTaxId` y `customerName`.** Con `issueInvoice` consume el consecutivo `INVOICE` de la sucursal (`A-000001`); sin él, ticket `V-`. `parkSale` los ignora. Ver [sales-history.md](./sales-history.md).
- **Los totales los calcula el servidor.** El cliente manda qué se vendió y cómo se pagó; el precio, el impuesto y el descuento se resuelven en `CheckoutService`. Si el total llegara hecho, esas reglas vivirían en dos sitios.
- **Sin caja abierta no se vende.** `createSale` exige turno antes de calcular nada.
- **Pasarse del límite de crédito no bloquea, pero exige `overLimitApproved`**, para que quede la huella de que alguien lo autorizó.
- **Anular solo alcanza al turno abierto.** Deshacer una venta de ayer es una devolución, que es otro documento.
- **La devolución decide a dónde va la plata, no la pantalla.** Si la venta fiada sigue con saldo, primero baja la deuda y solo lo que sobra se entrega; el método de pago se exige únicamente si sobra algo. En efectivo hace falta turno abierto **y** saldo en la gaveta. Ver [sale-returns.md](./sale-returns.md).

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

### Tipo de cambio

Lectura con `GqlAuthGuard` + `TenantGuard`. **La publicación oficial es visible para cualquier usuario autenticado**: la tasa del banco central no es información de un negocio concreto, vive sin `store_id` y la comparten todas las tiendas. Las comerciales sí están alcanzadas por la tienda.

**Registrar la tasa lo hace cualquiera de la tienda.** La tasa del día se teclea al abrir el mostrador, y hacer esperar al dueño significa operar la mañana entera con la de ayer. **Borrar lleva `StoreOwnerGuard`** y solo alcanza a las de la tienda.

| Operación | Qué hace |
|---|---|
| `ratesView(...)` | El histórico con nueve filtros. Cada fila trae `previousRate`, `change` y `daysSincePrevious`; la vista trae el piso, el techo y el promedio **de todo el filtro** |
| `rateSummary(from, to, days)` | La oficial y la comercial vigentes, el `spread` entre las dos, `missingToday`, `changeInRange` y la `series` del gráfico |
| `ratePairs(...)` | Los pares que ya tienen tasa, con la última y cuántas hay |
| `currencyOptions(...)` | Las monedas del catálogo, marcando la de la tienda |
| `exchangeRate(from, to, date)` | La tasa aplicable a una fecha, con respaldo a la última anterior |
| `convertCurrency(amount, from, to, date)` | Convierte, y devuelve **qué tasa aplicó** |
| `registerExchangeRate` | Registra o corrige. Idempotente por par, fecha y fuente |
| `deleteExchangeRate` | Borra una de la tienda. Rechaza las globales |

Cinco cosas que no son evidentes:

- **`change` compara con la anterior del mismo par, la misma fuente y el mismo dueño.** La ventana parte también por `store_id`: comparar la comercial de la tienda con la oficial global daría una variación inventada. Es la única cifra que hace legible una columna de números casi iguales.
- **`missingToday` es el dato con el que abre la pantalla.** Con el córdoba deslizándose todos los días, operar con la tasa de la semana pasada cuesta plata en cada cambio, y esa pérdida no aparece en ningún informe: se diluye en el margen de cada venta en dólares.
- **Las vigentes tienen respaldo a la anterior a propósito.** Si nadie registró la de hoy, la de ayer sigue siendo la que se está usando; esconderla sería peor que enseñarla con su fecha.
- **`daysSinceLast` y `daysSincePrevious` se restan en SQL.** `rate_date` llega como fecha a medianoche UTC, y restarla en JavaScript con la zona de Nicaragua corre el resultado un día entero.
- **La oficial no se borra, se sobrescribe.** Una tasa global mal capturada la comparten todas las tiendas, y permitir el borrado desde una la quitaría de las demás. El alta es idempotente: registrarla otra vez con el valor bueno la corrige.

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
| `updateTax` · `setTaxActive` | products | + `TenantGuard`, `StoreOwnerGuard` | El impuesto. La tasa en fracción; cambiarla no reescribe ventas ya cobradas |
| `createPriceList` · `updatePriceList` · `setPriceListActive` | products | + `TenantGuard`, `StoreOwnerGuard` | Las listas de precios. Siempre hay una «de siempre» y no se puede retirar |
| `createPaymentMethod` · `updatePaymentMethod` · `setPaymentMethodActive` | sales | + `TenantGuard`, `StoreOwnerGuard` | Las formas de cobro. Sin `type` en el update, y nunca se queda sin ninguna activa |
| `updateStoreProfile` | stores | + `TenantGuard`, `StoreOwnerGuard` | Nombre, razón social, RUC y contacto de la propia tienda |
| `updateStoreSettings` | stores | + `TenantGuard`, `StoreOwnerGuard` | Fiado, límite, comisiones y existencia negativa. **No** incluye zona horaria, moneda ni impuesto |
| `posTemplate(storeUuid)` | stores | + `TenantGuard` | La plantilla del mostrador. **Sin `StoreOwnerGuard`**: la lee el vendedor |
| `setStoreUserAccess` | users | + `TenantGuard`, `StoreOwnerGuard` | Da o quita el acceso a la tienda. La cuenta y el expediente no se tocan |
| `activateAccounting` | accounting | + `TenantGuard`, `StoreOwnerGuard` | Siembra el plan de cuentas, los diarios y los enlaces. Idempotente |
| `postAccountingEntries` | accounting | + `TenantGuard`, `StoreOwnerGuard` | Contabiliza la operación del rango. Devuelve el detalle por origen |
| `deleteExchangeRate` | exchange-rates | + `TenantGuard`, `StoreOwnerGuard` | Borra una tasa de la tienda. Rechaza las globales |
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
