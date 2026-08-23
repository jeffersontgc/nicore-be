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
`storeUsersView` y `setStoreUserAccess` son la lista de quién entra a la tienda y el interruptor de su acceso, acotados y solo para el dueño. Sustituyen a `users` y `user`, que no filtraban por tienda y dejaban a cualquier sesión listar las cuentas de toda la plataforma.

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
El dueño mantiene los datos de su tienda y su operación con `storeConfig`, `updateStoreProfile` y `updateStoreSettings`. Zona horaria, moneda e impuesto **no** se editan desde la tienda: reinterpretan lo ya registrado. Ver [store-config.md](./store-config.md).

**Dos resolvers sobre la misma tabla, a propósito.** `StoresResolver` acota por `TenantScope` y responde "mis tiendas"; `PlatformStoresResolver` va detrás de `PlatformAdminGuard` y responde "todas las tiendas". Unirlos obligaría a un `if (esSuperadmin)` dentro del aislamiento multi-tenant, que es justo la condición que un día falla abierta y expone todos los negocios a la vez.

`createStore` es el alta completa —dueño, tienda, sucursal, ajustes, suscripción y módulos del giro— en una transacción. Detalle en [api.md](./api.md#mutaciones).

### `employees`
14 entidades: `Employee`, `EmployeeUser`, `EmployeeBranch`, `Department`, `Position`, `EmployeePosition`, `EmployeeContract`, `EmployeeCompensation`, `EmployeeSchedule`, `EmployeeAttendance`, `EmployeeLeaveType`, `EmployeeLeave`, `EmployeeDocument`, `EmployeeStatusHistory`.
Queries: `employees` (paginado), `employee`, `departments`, `positions`.
Vistas: `employeeDirectory` (14 filtros), `employeeProfile`, `attendanceView`, `leavesView`, `departmentsView`, `positionsView`, `leaveTypesView`.
Mutations: `saveEmployee`, `setEmployeeStatus`, `saveEmployeeContract`, `saveEmployeeCompensation`, `saveEmployeeSchedule`, `employeeCheckIn`, `employeeCheckOut`, `adjustAttendance`, `requestEmployeeLeave`, `resolveEmployeeLeave`, `cancelEmployeeLeave`, `saveLeaveType`, `saveEmployeeDocument`, `deleteEmployeeDocument`, `saveDepartment`, `savePosition`.
`EmployeeUser` vincula opcionalmente un empleado con una cuenta de usuario: no todo empleado accede al sistema. **Terminar a alguien desactiva esa cuenta** en la misma transacción. `StoreOwnerGuard` cubre también las lecturas: la ficha expone sueldos. Ver [staff.md](./staff.md).

## Catálogo y clientes

### `products`
12 entidades: `Category` (jerárquica), `Brand`, `Unit`, `Product`, `ProductVariant`, `ProductBarcode`, `PriceList`, `PriceListItem`, `Tax`, `ProductVariantTax`, `ProductPriceHistory`, `ProductCostHistory`.
Queries: `products` (paginado), `catalogProducts` (la tabla del catálogo, con variantes, rango de precio y existencia agregados en una sola consulta), `product`, `variantStock`, `posCatalog`, `variantByBarcode`, `categories`, `brands`, `units`, `taxes`, `priceLists`.
Mutaciones (todas con `StoreOwnerGuard`): `createProduct`, `updateProduct`, `createProductVariant`, `updateProductVariant`, `addProductBarcode`, `removeProductBarcode`, `setPrimaryBarcode`, `createCategory`, `updateCategory`, `createUnit`, `createBrand`, `createTax`.
La lectura y la escritura viven en servicios distintos —`ProductsService` y `ProductsWriteService`— y las listas de apoyo en un tercero, `CatalogSetupService`.
El stock y los precios viven en la **variante**, no en el producto. `ProductVariant.trackingType` decide si se rastrea por lote, serie, ambos o ninguno.
El dueño personaliza los colores y la tipografía con `updateStoreBranding` y `resetStoreBranding`. La lectura (`storeBranding`) **no** lleva `StoreOwnerGuard`: el vendedor la necesita para que el punto de venta se pinte igual que lo ve el dueño. Ver [store-branding.md](./store-branding.md).

Los impuestos y las listas de precios se mantienen desde configuración: `updateTax`, `setTaxActive`, `createPriceList`, `updatePriceList`, `setPriceListActive`. **Nada se borra**, se retira. Ver [store-catalogs.md](./store-catalogs.md).

**El catálogo lo escribe el dueño.** El vendedor consulta precios todo el día y no debería poder cambiarlos: un precio editable desde el mostrador es la puerta de atrás por la que se vende barato a un conocido. De ahí que las mutaciones lleven `StoreOwnerGuard` y las consultas no.

**Cambiar precio o costo deja histórico**, y el alta también —con tipo `CREATE`—. Sin la primera fila, el histórico de un producto empieza en su primer cambio y no se puede saber con qué precio nació; sin las demás, subir el precio hoy reescribe la utilidad de todas las ventas pasadas.

**Nada se borra, salvo los códigos de barras.** Un producto con ventas se archiva —sale del punto de venta, los reportes quedan intactos— y archivarlo archiva sus variantes. El código sí se borra porque no es un hecho contable sino una etiqueta de cartón que el proveedor cambió, y dejarlo desactivado seguiría ocupando el índice único.

**El alta admite existencia inicial**, y entra por el libro de inventario como `ADJUSTMENT_IN` —no escribiendo el saldo—. Va sin documento de ajuste a propósito: `inventory_adjustments` modela un conteo —lo que dice el sistema contra lo que hay— y en una carga inicial no hay nada contra qué comparar.

`variantByBarcode` resuelve el escaneo: coincidencia exacta contra el índice único y acotada a la tienda, así que un código de otra tienda devuelve "no encontrado". Una variante puede tener varios códigos —el proveedor cambia el empaque y el viejo sigue en el estante—, por eso viven en `product_barcodes` y no en una columna. Ver [barcodes.md](./barcodes.md).

### `customers`
Entidades: `Customer`, `CustomerAddress`, `CustomerCreditAccount`, `CustomerCreditTransaction`.
Queries: `customerDirectory`, `customerProfile`, `customerStatement`, `customerSales`, `creditDebtors`, más las por entidad `customers` (paginado), `customer` y `customerAddresses`.
Mutaciones: `createCustomer`, `updateCustomer`, `setCustomerCreditTerms`, `addCustomerAddress`, `removeCustomerAddress`, `registerCreditPayment`, `adjustCustomerCredit`, `setCreditDueDate`.

Cinco servicios con un reparto claro: `CustomersService` lee por entidad, `CustomersWriteService` escribe la ficha, `CustomerViewsService` arma las pantallas, `CustomerCreditService` mueve el saldo y `CreditPaymentsService` decide de dónde viene el dinero de un abono.

**El módulo importa la caja**, y es lo único que el fiado toca fuera de sí mismo: el abono en efectivo entra a la gaveta con su propio tipo `CREDIT_PAYMENT` y con `credit_transaction_id` puesto. Es plata que no corresponde a ninguna venta del turno —sin registrarla el arqueo sale sobrado; registrada como venta, el reporte del día miente—. `CashRegistersModule` no importa nada, así que no hay ciclo.

**El saldo no se aplica cargo por cargo, pero la antigüedad sí se calcula.** En el fiado de barrio se abona a la cuenta, no a un fiado concreto, así que un cargo se considera vivo con **FIFO**: lo que queda de él es `clamp(saldo − cargos posteriores, 0, su importe)`. De ahí salen `overdue`, `openChargeCount` y `oldestDebtDays` sin necesidad de una tabla de aplicaciones.

**`averageDaysToPay` se calcula solo sobre los fiados ya saldados.** Uno que lleva tres meses sin pagar todavía no tiene días de pago, y contarlo como cero haría que el cliente pareciera puntualísimo justo cuando no lo es.

**El ajuste va en las dos direcciones**, así que su signo no se puede deducir del tipo: en el estado de cuenta sale de comparar su `balance_after` con el del movimiento anterior mediante `lag`, calculado sobre **toda** la cuenta y filtrado después —hacerlo dentro del rango daría un signo equivocado al primer ajuste de la página—.

**La cédula no se repite dentro de la tienda.** No hay índice único —la mayoría de clientes no tiene cédula—, pero dos fichas con la misma parten el fiado de una persona en dos saldos, que es exactamente lo que el límite existe para evitar; el error dice de quién es esa cédula.

### `suppliers`
Entidades: `Supplier`, `SupplierContact`, `SupplierAddress`, `SupplierProduct`, `SupplierCreditAccount`, `SupplierAccountTransaction`.
Queries: `supplierDirectory`, `supplierProfile`, `supplierContacts`, `supplierAddresses`, `supplierProducts`, `supplierStatement`, más las por entidad `suppliers` (paginado) y `supplier`.
Mutaciones: `createSupplier`, `updateSupplier`, `addSupplierContact`, `removeSupplierContact`, `addSupplierAddress`, `removeSupplierAddress`, `linkSupplierProduct`, `unlinkSupplierProduct`.

Cuatro servicios con un reparto claro: `SuppliersService` lee por entidad, `SuppliersWriteService` escribe la ficha, `SupplierViewsService` arma las pantallas y `SupplierAccountService` mueve el saldo.

**Nada se borra, salvo lo accesorio.** El proveedor se bloquea —sus facturas y su estado de cuenta siguen apuntando a él—; los contactos, las direcciones y los productos sí se quitan, porque son datos de agenda y no hechos contables.

**El saldo de la pantalla sale de `purchases`, no de `supplier_credit_accounts`.** El saldo de la cuenta dice cuánto, pero solo las facturas dicen **desde cuándo**, y sin eso no hay vencido que enseñar. Los agregados van en `LEFT JOIN LATERAL` y no en un `GROUP BY` único: cada uno tiene su filtro —las facturas abiertas no son las compras del año— y mezclarlos multiplica las filas e infla las sumas.

**`average_days_to_pay` se calcula solo sobre las facturas saldadas.** Una que lleva tres meses sin pagar todavía no tiene días de pago, y contarla como cero haría que la tienda pareciera puntualísima justo cuando no lo es.

**Un solo proveedor preferido por producto.** `linkSupplierProduct` es un `upsert` —volver a vincular corrige el precio en vez de fallar, que es lo que se hace de verdad— y al marcar preferido desmarca a los demás de esa misma variante: dos candidatos al reponer es no tener ninguno. El costo anterior se conserva en `last_cost`, que es lo que permite ver si subió.

**El estado de cuenta trae el saldo de arranque** cuando se filtra por fechas, leído del `balance_after` del último movimiento anterior al rango y no recalculado sumando: recalcularlo escondería cualquier descuadre en vez de enseñarlo.

`SupplierAccountService` es el espejo de `CustomerCreditService`: allá el saldo sube cuando alguien se lleva algo sin pagar, aquí sube cuando llega una factura sin pagar. La diferencia que importa es de dirección —**el saldo positivo es deuda nuestra**—. Sale del módulo porque la compra tiene que cargarla y abonarla dentro de **su** transacción.

A diferencia del fiado del cliente, **pasarse del límite avisa pero no bloquea**: el límite del proveedor es una referencia suya sobre cuánto nos fía, y si ya entregó la mercadería, rechazar la factura no deshace la entrega — solo deja la deuda sin registrar, que es peor.

## Operación comercial

### `sales`
19 entidades. Flujo `SalesQuote` → `SalesOrder` → `Sale`, más `SaleItem`, `SaleItemTax`, `SaleSeller`, `SaleDiscount`, `SaleItemDiscount`, `PaymentMethod`, `SalePayment`, `SaleStatusHistory`, `Promotion` (+ productos y categorías), `SaleReturn`, `SaleReturnItem`, `SaleReturnPayment`.
Queries: `sales`, `sale`, `salesOrders`, `salesOrder`, `salesQuotes`, `salesQuote`, `paymentMethods`, `returnableSale`, `saleReturnsView`.
`SaleSeller` permite repartir una venta entre varios vendedores, base del cálculo de comisiones.
Las devoluciones son documento aparte —nota de crédito `NC-…`— y no anulan la venta: bajan la deuda antes de entregar plata, y en efectivo exigen caja abierta con saldo. Ver [sale-returns.md](./sale-returns.md).

### `cash-registers`
Entidades: `CashRegister`, `CashRegisterSession`, `CashMovement`.
Queries: `cashRegisters` (paginado), `cashRegister`.

### `inventory`
11 entidades: `InventoryBalance`, `InventoryMovement`, `InventoryLot`, `InventorySerial`, `InventoryAdjustment` (+ ítems), `StockTransfer` (+ ítems), `InventoryCount` (+ ítems), `InventoryReservation`.
Queries: `inventoryStock` (la pantalla de existencias, con valor y mínimos), `inventoryLedger` (el libro, con el documento que originó cada asiento), `inventoryAdjustments`, `adjustmentLines`, `stockTransfers`, `transferLines`, más las por entidad `inventoryBalances`, `inventoryMovements`, `inventoryAdjustment`, `stockTransfer`, `inventoryCount`.
Mutaciones: `createInventoryAdjustment`, `createStockTransfer`, `shipStockTransfer`, `receiveStockTransfer`, `cancelStockTransfer`, `setStockLevels`.
`InventoryBalance` guarda el saldo por variante y sucursal; `InventoryMovement` es el libro de todos los movimientos con su tipo.

Cuatro servicios y no uno: `InventoryService` y `InventoryViewsService` leen —el segundo con las consultas planas de las pantallas—, `InventoryWriteService` conoce los documentos y sus estados, y `InventoryPostingService` es **el único que mueve saldos**. Los tres primeros nunca escriben `inventory_balances` directamente.

**El ajuste se registra ya asentado, sin borrador.** Contar el estante y guardar el papel para después es lo que hace que el ajuste corrija contra el saldo de ayer. Y **manda lo contado, no la diferencia**: la resta la hace el servidor contra el saldo que bloquea, porque dos conteos simultáneos de la misma variante aplicarían los dos su diferencia sobre el mismo saldo de partida y el resultado no sería ninguno de los dos conteos.

**Un traslado son dos asientos en dos momentos.** Sale del origen al enviar y entra al destino al recibir; entre los dos no está en ninguna sucursal, que es correcto —está en la carretera—. Sumarlo al destino al enviar haría que se vendiera algo que todavía no llegó.

**Se puede recibir menos de lo enviado, y la diferencia no vuelve al origen.** Se perdió en el camino, y el libro tiene que decir eso: queda como una salida sin su entrada. Cancelar un traslado **en tránsito** sí devuelve la mercadería, porque ahí no se perdió nada.

**Las escrituras son del dueño, salvo recibir.** Un ajuste es la vía directa para tapar un faltante. Recibir va sin `StoreOwnerGuard` porque quien cuenta las cajas en la puerta es quien atiende el destino, y esperar al dueño deja la mercadería fuera del sistema toda la tarde.

### `purchases`
10 entidades. Flujo `PurchaseOrder` → `PurchaseReceipt` → `Purchase`, más ítems, impuestos, `PurchasePayment`, `PurchaseReturn` (+ ítems).
Queries: `purchaseOrdersView`, `purchaseReceipts`, `purchaseInvoices`, `purchaseReturns`, `purchasePayables`, las de líneas (`purchaseOrderLines`, `purchaseReceiptLines`, `purchaseInvoiceLines`, `purchaseReturnLines`), `purchaseInvoicePayments`, más las por entidad `purchases`, `purchase`, `purchaseOrders`, `purchaseOrder`.
Mutaciones: `createPurchaseOrder`, `sendPurchaseOrder`, `confirmPurchaseOrder`, `closePurchaseOrder`, `cancelPurchaseOrder`, `receivePurchase`, `createPurchaseInvoice`, `payPurchaseInvoice`, `cancelPurchaseInvoice`, `createPurchaseReturn`.

Cuatro servicios: `PurchaseOrdersService` mueve mercadería —pedido y recepción—, `PurchaseBillingService` mueve dinero —factura, pago y devolución—, `PurchaseViewsService` lee y `PurchaseContextService` resuelve lo que los tres necesitan igual.

**Las tres patas ocurren en momentos distintos y por eso son tres documentos.**

- **El pedido no mueve nada.** Es una intención: alguien escribió una lista.
- **La recepción mueve el inventario y el costo.** La mercadería entra cuando llega, no cuando llega el papel. Puede venir **sin pedido**: media compra de pulpería es alguien que aparece con la camioneta.
- **La factura crea la deuda.** La mercadería puede llevar una semana en la bodega antes de que llegue el papel, y hasta entonces no hay nada que pagar. **No vuelve a mover inventario**: hacerlo duplicaría la existencia.

**El costo promedio se pondera en la recepción.** Veinte sacos comprados a 300 y diez a 400 no valen 400 cada uno, valen 333,33. Guardar solo el último costo haría que el reporte de utilidad del mes cambiara porque llegó un pedido más caro. `last_cost` se guarda igual, porque responde a otra pregunta —"¿a cómo me lo dejó la última vez?"— y es la que sirve para negociar.

**Pagar en efectivo sale de la caja abierta** y deja su `WITHDRAWAL` en `cash_movements`, enlazado por la referencia —no hay columna `purchase_payment_id`—. Sin eso, el arqueo de la noche sale corto y nadie sabe por qué.

**La devolución baja la deuda, no la paga.** Va con su propio tipo en el estado de cuenta del proveedor: no se le pagó nada, se le devolvió mercadería.

**Cancelar y cerrar un pedido no son lo mismo.** Cerrar es "llegó lo que llegó y no esperamos más"; cancelar es "no llegó nada", y con mercadería ya recibida se rechaza —deshacer el pedido dejaría esa entrada sin documento que la explique—.

**Series de numeración propias.** `PURCHASE_ORDER`, `PURCHASE_RECEIPT`, `PURCHASE_INVOICE` y `PURCHASE_RETURN` se añadieron a `document_type` en la migración `1756300000000-PurchaseDocuments`: `document_sequences` se indexa por tipo, así que reutilizar `ORDER` habría puesto el pedido de compra a compartir contador con el de venta.

### `deliveries`
Entidades: `Delivery`, `DeliveryItem`, `DeliveryStatusHistory`, `DeliveryAddress`.
Queries: `deliveriesBoard`, `deliveryDetail`, `deliverySummary`, `deliveryCouriers`, `deliveryCities`, más las por entidad `deliveries` (paginado) y `delivery`.
Mutaciones: `createDelivery`, `updateDelivery`, `advanceDelivery`, `cancelDelivery`, `assignDeliveryCourier`, `rescheduleDelivery`, `collectDelivery`.

Tres servicios: `DeliveriesService` lee por entidad, `DeliveriesWriteService` maneja el recorrido y `DeliveryViewsService` arma las pantallas. **El recorrido en sí vive suelto en `services/delivery-flow.ts`**, no dentro del servicio, porque lo consultan los dos lados: la mutación que mueve el estado y la ficha, que le enseña al usuario los botones que de verdad va a funcionar. Con la regla escrita solo en el servicio, la pantalla tendría que adivinarla —y adivinaría distinto—.

**La entrega no mueve inventario.** Es la decisión que sostiene el módulo: la mercadería salió del almacén cuando se vendió, y descontarla otra vez al despacharla dejaría la existencia en negativo una vez por reparto. La entrega es un documento de logística, no de almacén —y por eso `DeliveriesModule` **no importa** `InventoryModule`.

**El recorrido, y por qué tiene las puertas que tiene.**

```
PENDIENTE → PREPARANDO → LISTA → EN RUTA → ENTREGADA → DEVUELTA
                                   └→ FALLÓ → EN RUTA (reintento)
```

- **`LISTA → ENTREGADA` sin pasar por la calle está permitido.** En una pulpería el muchacho sale y vuelve, y obligar a marcar la salida sería un toque más que nadie da. Cuando sí se marca, `shipped_at` queda escrito y el tiempo en ruta se puede medir; cuando no, queda nulo y se sabe por qué.
- **Salir a la calle exige repartidor.** Es la única puerta con llave: una entrega en ruta sin nombre es mercadería que nadie sabe quién tiene.
- **Fallar no es el final.** Casi siempre se reintenta al día siguiente, así que `FAILED` vuelve a `IN_TRANSIT` sin crear otro documento.
- **El retiro en tienda no pasa por la calle.** `nextStatuses` recorta `IN_TRANSIT` para `PICKUP`: ofrecerlo ensuciaría el historial con una salida que no ocurrió.
- **Fallar, cancelar y devolver exigen motivo**, y lo exige el servidor. Es lo único que permite arreglarlo la próxima vez y lo único que se puede contestar cuando el cliente reclama tres días después.

**Cada cambio deja fila en `delivery_status_history`** — también asignar repartidor y reprogramar, que no cambian el estado. Sin eso no se contesta "¿a qué hora salió?", "¿quién la llevaba?" ni "¿por qué no llegó el martes?".

**El cobro contra entrega es un abono.** `collectDelivery` marca la entrega como cobrada y, si la venta había quedado a deber en la cuenta del cliente, llama a `CreditPaymentsService`: baja el saldo y mete el efectivo en la caja abierta. No hay una segunda vía para que entre dinero —dos vías serían dos verdades sobre el mismo billete—. Se acota al mínimo entre el saldo del cliente y lo que **esa** venta dejó a deber: cobrar el saldo entero en la puerta sería cobrarle de paso lo de la semana pasada.

**Despacho parcial.** Con venta, las líneas salen de lo que quede por despachar, descontando lo que otras entregas ya se llevaron: dos despachos que suman más de lo vendido es mercadería que sale dos veces. También se puede crear **sin venta** —el cliente llamó, la mercadería sale y se factura después—.

**Serie propia.** `DELIVERY` se añadió a `document_type` en la migración `1756400000000-DeliveryDocuments`. No es un documento fiscal —la factura la emitió la venta— pero sí hace falta numerarlo: la entrega se nombra por teléfono, y "el pedido de la señora de la esquina" no es un identificador.

## Finanzas

### `accounting`
9 entidades: `AccountingPeriod`, `Account` (plan de cuentas jerárquico), `AccountingJournal`, `JournalEntry`, `JournalEntryLine`, `AccountingAccountMapping`, `FinancialAccount`, `BankTransaction`, `BankReconciliation`.

Cuatro servicios con responsabilidades separadas: `AccountingSetupService` arma la contabilidad y abre y cierra los períodos, `PostingService` es **el motor de asientos** que contabiliza la operación, `AccountingWriteService` escribe lo que va a mano —asientos manuales, plan de cuentas, banco y conciliación— y `AccountingViewsService` sirve los informes. Detalle en [accounting.md](./accounting.md).
Queries: `accountingOverview`, `accountingPending`, `journalView`, `journalEntryDetail`, `ledgerView`, `trialBalance`, `incomeStatement`, `balanceSheet`, `chartOfAccounts`, `accountingMappings`, `accountingPeriodsView`, `financialAccountsView`, `bankTransactionsView`, `bankReconciliationsView`, más las por entidad `journalEntries`, `journalEntry`, `accounts` y `financialAccounts`.
Mutaciones: `activateAccounting`, `postAccountingEntries`, `createJournalEntry`, `updateJournalEntry`, `postJournalEntry`, `voidJournalEntry`, `reverseJournalEntry`, `closeAccountingPeriod`, `reopenAccountingPeriod`, `lockAccountingPeriod`, `saveAccount`, `setAccountingMapping`, `saveFinancialAccount`, `registerBankTransaction`, `deleteBankTransaction`, `startBankReconciliation`, `setBankTransactionReconciled`, `completeBankReconciliation`, `cancelBankReconciliation`.

**Toda la lectura lleva `StoreOwnerGuard`**, no solo la escritura: es la excepción a la regla del resto de los módulos. Un vendedor necesita el catálogo y el inventario para atender, pero el estado de resultados dice cuánto gana el negocio, y enseñarlo a todo el personal es una decisión que el dueño no tomó.

### `expenses`
Entidades: `ExpenseCategory`, `Expense`, `ExpenseItem`, `ExpensePayment`.
Queries: `expensesView`, `expenseDetail`, `expenseSummary`, `expenseCategoriesView`, mas las por entidad `expenses` (paginado), `expense` y `expenseCategories`.
Mutaciones: `createExpense`, `updateExpense`, `approveExpense`, `payExpense`, `cancelExpense`, `saveExpenseCategory`.

Tres servicios: `ExpensesService` lee por entidad, `ExpensesWriteService` maneja el ciclo -apuntar, aprobar, pagar, cancelar- y `ExpenseViewsService` arma las pantallas.

**El gasto nace en borrador y aprobar es una decision aparte.** Lo apunta quien recibe el papel en el mostrador; lo aprueba el dueno. Fundirlo en un paso quitaria el unico control que la tienda tiene sobre lo que se gasta, y con el se cae el sentido del borrador.

**Pagar en efectivo sale de la caja abierta**, con su `WITHDRAWAL` enlazado por la referencia -no hay columna `expense_payment_id` en `cash_movements`-. Sin ese movimiento el arqueo de la noche sale corto y nadie sabe por que. Sin turno abierto el pago se rechaza.

**La categoria va en la linea, no en el gasto.** Un mismo recibo mezcla cosas: el pago al ferretero trae material y flete. Por eso el reparto por categoria del resumen agrupa sobre `expense_items` y no sobre `expenses`, y lo pendiente de cada tramo se reparte a prorrata de lo que pesa la linea -el pago es del gasto entero, no de una linea suya-.

**Los totales se recalculan del detalle, no se aceptan.** El cliente manda cantidades e impuestos; el importe lo suma el servidor. `refreshTotals` va en dos sentencias: la segunda necesita el `total` que acaba de escribir la primera.

**El impuesto se manda tal como viene en el papel**, no se calcula. Quien emite el recibo redondea a su manera, y un gasto que no cuadra al centavo con su comprobante es una discusion cada mes.

**Cancelar pone lo pendiente en cero.** Un gasto cancelado no es una deuda; dejar el importe ahi lo haria sumar en "lo que falta pagar" para siempre. El total se conserva, que es lo que documenta que se anulo. Y solo se cancela **sin pagos aplicados**: con plata ya entregada, cancelar dejaria ese pago sin documento que lo explique.

**Serie propia.** `EXPENSE` se anadio a `document_type` en la migracion `1756500000000-ExpenseDocuments`. El gasto de tienda -sin sucursal- se numera contra la principal: `document_sequences` se indexa por sucursal y dos NULL no chocan en un indice unico.

### `commissions`
Entidades: `CommissionPlan`, `CommissionRule`, `EmployeeCommissionPlan`, `CommissionEntry`, `CommissionSettlement`.
Queries: `commissionEntries` (paginado), `commissionPlans`, `commissionPlan`.
Vistas: `commissionOverview`, `commissionEntriesView` (13 filtros), `commissionPlansView`, `commissionAssignments`, `commissionSettlements`.
Mutations: `accrueCommissions`, `saveCommissionPlan`, `saveCommissionRule`, `deactivateCommissionRule`, `assignCommissionPlan`, `endCommissionAssignment`, `approveCommissions`, `unapproveCommissions`, `cancelCommissionEntry`, `createCommissionSettlement`, `payCommissionSettlement`, `cancelCommissionSettlement`.
La comisión se gana **al cobrar**: el motor calcula lo que debería estar devengado según lo cobrado de cada venta y escribe la diferencia, así que el registro solo crece y volver a calcular es seguro. Aprobar y pagar escriben por `PostingService`; pagar en efectivo registra un retiro de caja. Importa `AccountingModule`. Ver [commissions.md](./commissions.md).

### `exchange-rates`
Entidades: `Currency`, `ExchangeRate`.
Queries: `exchangeRates` (paginado), `currencies`, `exchangeRate` (resolución por fecha), `convertCurrency`, `ratesView`, `rateSummary`, `ratePairs`, `currencyOptions`. Mutaciones: `registerExchangeRate`, `deleteExchangeRate`.

Fuente de verdad de las tasas de cambio, con histórico por fecha y distinción entre la tasa oficial del país y la tasa propia de cada negocio. Sustituye la captura manual que implicaban las columnas `exchange_rate` sueltas de ventas, compras y gastos. Detalle en [exchange-rates.md](./exchange-rates.md).

`RateViewsService` sirve la pantalla `/tipo-de-cambio`: el histórico con nueve filtros y la variación de cada fila —una función de ventana partida por par, fuente y dueño—, el resumen del par con la brecha entre la oficial y la comercial, y el aviso de que falta registrar la de hoy, que es el dato con el que se abre la pantalla.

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

## Auditoría

`auditLogs` lista, y **`auditLogDetail(uuid)` es la pantalla**. Va aparte de
`auditLog`, que devuelve la entidad con sus relaciones, porque contesta otra
pregunta: no «cuál es este registro» sino «qué pasó exactamente y qué más pasó
alrededor».

Lo que añade sobre la entidad, y por qué cada cosa:

- **`sameRequest`** — lo demás que se escribió en la misma petición, agrupado
  por `request_id`. Guardar una pantalla de configuración puede tocar tres
  tablas; en la lista se ven como tres hechos sin relación, con el mismo
  segundo.
- **`entityHistory`** y **`entityTouchCount`** — qué más le ha pasado al mismo
  objeto. Es lo que convierte «cambió el impuesto» en «cambió el impuesto por
  tercera vez este mes», que es la pregunta que trae a alguien a auditoría.

Tres consultas, no una por vecino: las dos listas se piden enteras y acotadas
a 25. El alcance del inquilino va en el `where` de las tres, así que un
registro de otra tienda contesta «no encontrado» en vez de revelar que existe.
