# 🧩 Módulos

22 módulos de dominio, más `auth`, `realtime` y la infraestructura común. Todos siguen la estructura de [standards.md](./standards.md).

> **Estado actual:** las entidades, relaciones y configuración están completas, y
> las consultas de lectura van acotadas por `TenantScope`. Los módulos de la
> operación de tienda —ventas, inventario, compras, caja— exponen solo
> **lecturas** (listados paginados y búsqueda por `uuid`): sus mutaciones son la
> siguiente fase.
>
> Implementados de extremo a extremo: `auth`, `subscriptions`, `billing`,
> `exchange-rates` y `dashboards`.

## Identidad y acceso

### `auth`
Autenticación completa con JWT, sesiones persistidas y rotación de refresh tokens. Documentado aparte en [auth.md](./auth.md).

### `users`
Entidades: `User`, `UserSession`, `UserInvitation`, `UserTenant`, `UserTenantStore`, `UserTenantBranch`.
Queries: `me`, `myTenants`, `users` (paginado), `user`. Mutaciones: `updateMyProfile`, `createSeller`.

`createSeller` da de alta un vendedor con su ficha de empleado en una sola transacción — sin `Employee` no podría figurar en `sale_sellers` ni cobrar comisiones. Solo el dueño puede invocarla. Ver [auth.md](./auth.md#alta-de-vendedores).

`UsersService.create()` es el único punto de creación de usuarios: crea la fila en `users` **y su membresía en `users_tenants`** dentro de una transacción. `AuthService.register()` lo invoca; ver [auth.md](./auth.md#registro-usuario--membresía).

### `roles`
Entidades: `Role`, `Permission`, `RolePermission`.
Queries: `roles`, `role` (con sus permisos), `permissions`.

Tres roles sembrados por migración: `SYSTEM` (plataforma), `OWNER` y `SELLER` (tienda). Detalle en [auth.md](./auth.md#roles).

## Organización

### `stores`
Entidades: `BusinessType`, `Store`, `StoreBranch`, `StoreSetting`, `BranchSetting`, `DocumentSequence`.
Queries de tienda: `stores` (paginado), `store`, `businessTypes`, `storeBranches`.
Queries de plataforma: `platformStores` (paginado, con filtros), `platformStore`. Mutación: `createStore`.
`DocumentSequence` gobierna la numeración de cotizaciones, órdenes, recibos, facturas y notas de crédito por tienda o sucursal.

**Dos resolvers sobre la misma tabla, a propósito.** `StoresResolver` acota por `TenantScope` y responde "mis tiendas"; `PlatformStoresResolver` va detrás de `PlatformAdminGuard` y responde "todas las tiendas". Unirlos obligaría a un `if (esSuperadmin)` dentro del aislamiento multi-tenant, que es justo la condición que un día falla abierta y expone todos los negocios a la vez.

`createStore` es el alta completa —dueño, tienda, sucursal, ajustes, suscripción y módulos del giro— en una transacción. Detalle en [api.md](./api.md#mutaciones).

### `employees`
14 entidades: `Employee`, `EmployeeUser`, `EmployeeBranch`, `Department`, `Position`, `EmployeePosition`, `EmployeeContract`, `EmployeeCompensation`, `EmployeeSchedule`, `EmployeeAttendance`, `EmployeeLeaveType`, `EmployeeLeave`, `EmployeeDocument`, `EmployeeStatusHistory`.
Queries: `employees` (paginado), `employee`, `departments`, `positions`.
`EmployeeUser` vincula opcionalmente un empleado con una cuenta de usuario: no todo empleado accede al sistema.

## Catálogo y clientes

### `products`
12 entidades: `Category` (jerárquica), `Brand`, `Unit`, `Product`, `ProductVariant`, `ProductBarcode`, `PriceList`, `PriceListItem`, `Tax`, `ProductVariantTax`, `ProductPriceHistory`, `ProductCostHistory`.
Queries: `products` (paginado, con filtros por categoría, marca y estado), `product`, `variantByBarcode`, `categories`, `brands`, `units`, `taxes`, `priceLists`.
El stock y los precios viven en la **variante**, no en el producto. `ProductVariant.trackingType` decide si se rastrea por lote, serie, ambos o ninguno.

`variantByBarcode` resuelve el escaneo: coincidencia exacta contra el índice único y acotada a la tienda, así que un código de otra tienda devuelve "no encontrado". Una variante puede tener varios códigos —el proveedor cambia el empaque y el viejo sigue en el estante—, por eso viven en `product_barcodes` y no en una columna. Ver [barcodes.md](./barcodes.md).

### `customers`
Entidades: `Customer`, `CustomerAddress`, `CustomerCreditAccount`, `CustomerCreditTransaction`.
Queries: `customers` (paginado), `customer`, `customerAddresses`.

### `suppliers`
Entidades: `Supplier`, `SupplierContact`, `SupplierAddress`, `SupplierProduct`, `SupplierCreditAccount`, `SupplierAccountTransaction`.
Queries: `suppliers` (paginado), `supplier`.

## Operación comercial

### `sales`
19 entidades. Flujo `SalesQuote` → `SalesOrder` → `Sale`, más `SaleItem`, `SaleItemTax`, `SaleSeller`, `SaleDiscount`, `SaleItemDiscount`, `PaymentMethod`, `SalePayment`, `SaleStatusHistory`, `Promotion` (+ productos y categorías), `SaleReturn`, `SaleReturnItem`, `SaleReturnPayment`.
Queries: `sales`, `sale`, `salesOrders`, `salesOrder`, `salesQuotes`, `salesQuote`, `paymentMethods`.
`SaleSeller` permite repartir una venta entre varios vendedores, base del cálculo de comisiones.

### `cash-registers`
Entidades: `CashRegister`, `CashRegisterSession`, `CashMovement`.
Queries: `cashRegisters` (paginado), `cashRegister`.

### `inventory`
11 entidades: `InventoryBalance`, `InventoryMovement`, `InventoryLot`, `InventorySerial`, `InventoryAdjustment` (+ ítems), `StockTransfer` (+ ítems), `InventoryCount` (+ ítems), `InventoryReservation`.
Queries: `inventoryBalances`, `inventoryMovements`, `inventoryAdjustment`, `stockTransfer`, `inventoryCount`.
`InventoryBalance` guarda el saldo por variante y sucursal; `InventoryMovement` es el libro de todos los movimientos con su tipo.

### `purchases`
10 entidades. Flujo `PurchaseOrder` → `PurchaseReceipt` → `Purchase`, más ítems, impuestos, `PurchasePayment`, `PurchaseReturn` (+ ítems).
Queries: `purchases`, `purchase`, `purchaseOrders`, `purchaseOrder`.

### `deliveries`
Entidades: `Delivery`, `DeliveryItem`, `DeliveryStatusHistory`, `DeliveryAddress`.
Queries: `deliveries` (paginado), `delivery`.

## Finanzas

### `accounting`
9 entidades: `AccountingPeriod`, `Account` (plan de cuentas jerárquico), `AccountingJournal`, `JournalEntry`, `JournalEntryLine`, `AccountingAccountMapping`, `FinancialAccount`, `BankTransaction`, `BankReconciliation`.
Queries: `journalEntries` (paginado), `journalEntry` (con sus líneas), `accounts`, `financialAccounts`.

### `expenses`
Entidades: `ExpenseCategory`, `Expense`, `ExpenseItem`, `ExpensePayment`.
Queries: `expenses` (paginado), `expense`, `expenseCategories`.

### `commissions`
Entidades: `CommissionPlan`, `CommissionRule`, `EmployeeCommissionPlan`, `CommissionEntry`.
Queries: `commissionEntries` (paginado), `commissionPlans`, `commissionPlan`.

### `exchange-rates`
Entidades: `Currency`, `ExchangeRate`.
Queries: `exchangeRates` (paginado), `currencies`, `exchangeRate` (resolución por fecha), `convertCurrency`. Mutación: `registerExchangeRate`.

Fuente de verdad de las tasas de cambio, con histórico por fecha y distinción entre la tasa oficial del país y la tasa propia de cada negocio. Sustituye la captura manual que implicaban las columnas `exchange_rate` sueltas de ventas, compras y gastos. Detalle en [exchange-rates.md](./exchange-rates.md).

### `dashboards`
**Sin entidades.** Agregaciones para los paneles, resueltas con SQL directo sobre tablas de otros módulos.
Queries del console (`PlatformAdminGuard`): `consoleOverview`, `consolePortfolio`, `consoleCollections`, `consoleGrowth`, `consoleTrialsEnding`.
El panel de tienda está pendiente. Detalle en [dashboards.md](./dashboards.md).

## Plataforma

Lo que Nicore le cobra a la tienda, no lo que la tienda factura. Diseño completo en [plans-and-billing.md](./plans-and-billing.md).

### `subscriptions`
8 entidades: `Module`, `Plan`, `PlanModule`, `PlanLimit`, `BusinessTypeModule`, `StoreSubscription`, `StoreModule`, `StoreLimit`.
Queries: `mySubscription`, `myEnabledModules`, `myLimits`, `plans`, `modules`.

Resuelve en cascada qué ve y hasta dónde puede crecer una tienda: **ajuste de la tienda → plan → plantilla del tipo de negocio**. Así se venden planes estándar y se hacen excepciones puntuales, que es lo que pasa vendiendo en persona.

**Es un resolver de lectura y nada más.** Asignar plan, encender módulos o subir topes es administración de plataforma y va en rutas propias con `PlatformAdminGuard`; una mutación de superadministrador dentro de un resolver de tienda es la excepción que un día falla abierta y deja al cliente activarse lo que no pagó. Hoy esos cambios se hacen por base de datos.

`Module` es el catálogo de módulos vendibles, no un `@Module` de NestJS: conviene renombrarla al importarla.

### `billing`
Entidades: `PlatformCharge`, `PlatformPayment`.
Queries: `overdueStores` (paginado), `storeCharges`, `platformCharge`, `collectionSummary`. Mutación: `registerPlatformPayment`.

Todo el resolver va detrás de `GqlAuthGuard` + `PlatformAdminGuard`. Admite **pagos parciales** —en cobro presencial pasa constantemente— y saldar el cargo **reactiva la tienda automáticamente**; suspender, en cambio, es manual.

Lo que falta es lo que llena la tabla: **nada genera los cargos del período todavía**, así que mora, cobranza y recaudación se ven vacías aunque estén bien construidas.

## Transversales

### `notifications`
10 entidades: `NotificationTemplate`, `Notification`, `NotificationRecipient`, `NotificationDelivery`, `NotificationDeliveryAttempt`, `UserNotification`, `NotificationPreference`, `NotificationDevice`, `NotificationEvent`, `NotificationEventChannel`.
Queries: `myNotifications` (paginado), `notification`.
Único módulo con **cola BullMQ**: `notifications`, procesada por `NotificationsFanoutProcessor` (esqueleto, pendiente de implementar el reparto multicanal).

### `audit`
Entidades: `AuditLog`, `AuditLogChange`, `IdempotencyKey`.
Queries: `auditLogs` (paginado), `auditLog`.
`AuditLogChange` guarda el diff campo a campo. `IdempotencyKey` permite reintentar operaciones sin duplicarlas.

### `attachments`
Entidad: `Attachment` — adjuntos polimórficos (`entityType` + `entityId`) con visibilidad `PRIVATE`/`STORE`/`PUBLIC`.
Queries: `attachments` (paginado), `attachment`.

### `realtime`
`RealtimeGateway` sobre socket.io. Ver [realtime.md](./realtime.md).
