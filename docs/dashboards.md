# 📊 Paneles

Consultas de agregación para el panel del console y los reportes de la tienda.

> **Estado: los dos lados implementados y verificados.** Las cinco consultas del
> console y las ocho de la tienda funcionan contra datos reales.

## Un módulo sin entidades

`src/dashboards/` no tiene carpeta `entities/` ni `TypeOrmModule.forFeature`. Es
deliberado y es la única excepción a [standards.md](./standards.md):

- **No gobierna ninguna tabla.** Son agregaciones sobre tablas de `stores`,
  `subscriptions`, `billing`, `sales`, `inventory` y el resto. Registrar aquí
  esas entidades solo para leerlas daría a entender que este módulo manda sobre
  ellas, y no manda: solo mira.
- **Se resuelve con SQL directo** contra el `DataSource`. Un `GROUP BY` con
  varios `FILTER` es legible en SQL e ilegible armado con el query builder.

```
src/dashboards/
├── dashboards.module.ts
├── dto/console-dashboard.args.ts
├── dto/store-reports.args.ts
├── models/console-dashboard.ts
├── models/store-reports.ts
├── resolvers/console-dashboard.resolver.ts
├── resolvers/store-reports.resolver.ts
├── services/console-dashboard.service.ts
└── services/store-reports.service.ts
```

Los dos lados comparten módulo y no comparten nada más: el del console mira la
plataforma y va detrás de `PlatformAdminGuard`; el de la tienda mira un negocio,
va acotado por `TenantScope` y **agrupa las fechas en la zona de la tienda, no
en la de Nicore**.

## Por qué está partido

Una sola consulta que devuelva todo obliga a traer doce meses de histórico para
pintar cuatro números. Se partió en una **portada corta** y **sub-páginas**: cada
sección se pide cuando se abre.

| Consulta | Para |
|---|---|
| `consoleOverview` | La portada: cartera, cobranza del mes, mora y trials |
| `consolePortfolio` | Cartera por plan, por estado y por giro |
| `consoleCollections(from, to)` | Cobranza de un rango, con formas de pago |
| `consoleGrowth(months)` | Serie mensual de altas, bajas, emitido y cobrado |
| `consoleTrialsEnding(days)` | A quién hay que llamar esta semana |

Todas van detrás de `GqlAuthGuard` + `PlatformAdminGuard`.

El detalle de la mora no está aquí: ya existe `overdueStores` en `billing`. La
portada solo trae el resumen para no duplicar la consulta.

## La zona horaria no es opcional

Postgres corre en UTC y Nicaragua es UTC−6. **Todo lo que agrupa por fecha
convierte** a `config.timezone` (`PLATFORM_TIMEZONE`, por defecto
`America/Managua`).

Es la zona de Nicore, no la de una tienda: se trata de su propia cobranza.

Sin convertir, un cobro registrado a las 7 de la noche del último día del mes
cae en el mes siguiente y la recaudación sale mal **sin lanzar ningún error**.
Comprobado con un pago el `2026-09-01T02:00:00Z`, que en Managua es el
`2026-08-31 20:00`:

```
AGOSTO     collected: 611   (500 + 111)   ← cae aquí, correcto
SEPTIEMBRE collected: 0
```

## Emitido y cobrado son dos preguntas

No tienen por qué coincidir, y mostrar solo uno hace creer que falta plata
cuando lo que hay es desfase.

| Campo | Se mide por | Responde |
|---|---|---|
| `charged` | `period_start` del cargo | Cuánto facturé de este período |
| `collected` | `paid_at` del pago | Cuánto entró en este período |
| `pending` | `amount - paid_amount` | Cuánto falta de lo emitido |

Se cobra en agosto lo emitido en julio. Es normal y el panel tiene que
mostrarlo, no esconderlo.

## El recurrente usa lo pactado, no el precio de lista

`monthlyRecurring` suma `agreed_price` y solo cae a `plans.reference_price` si
no se pactó nada. La venta es presencial y el precio se negocia: el precio de
lista miente sobre lo que de verdad entra cada mes.

Cuenta solo las suscripciones vivas —`TRIAL`, `ACTIVE`, `OVERDUE`—. Una tienda
suspendida sigue siendo cartera pero no está pagando; sumarla infla el número.

## Los tres cortes son la misma población

En `consolePortfolio`, `byPlan`, `byStatus` y `byBusinessType` cortan **el mismo
conjunto**, así que sus sumas tienen que coincidir con `total`.

Esto se rompió durante el desarrollo: `total` salía de `byPlan`, que excluía las
suspendidas, y decía 3 mientras el desglose de abajo sumaba 4. Un número de
cabecera que contradice su propio desglose destruye la confianza en el panel
entero.

Ahora `total` se deriva de `byStatus`, y en `byPlan` el `store_count` cuenta
todas mientras `monthly_value` filtra solo las vivas.

## La serie mensual no tiene huecos

`consoleGrowth` genera los meses con `generate_series` y pega las métricas con
`LEFT JOIN`. Un mes sin actividad aparece en cero:

```
2026-03  altas:1  bajas:0  emitido:0     cobrado:0
2026-04  altas:0  bajas:0  emitido:0     cobrado:0     ← existe, en cero
2026-05  altas:1  bajas:0  emitido:0     cobrado:0
2026-06  altas:0  bajas:0  emitido:500   cobrado:200
```

Si el mes vacío desapareciera, el gráfico dibujaría una recta entre marzo y mayo
y sugeriría una continuidad que no existió.

## Rendimiento

### DataLoader: no aplica aquí

DataLoader resuelve el problema N+1 de GraphQL: cuando un `@ResolveField`
carga la relación de cada elemento de una lista, cincuenta productos disparan
cincuenta consultas por su categoría. DataLoader las agrupa en una.

**Este módulo no tiene ese problema.** Son consultas de agregación que devuelven
escalares y filas ya unidas; no hay resolución por elemento que batchear.
Montarlo aquí agregaría maquinaria que no agrupa nada.

De hecho **el proyecto entero no tiene ni un `@ResolveField`** hoy: las
relaciones se cargan con `relations` en el servicio y GraphQL solo lee el objeto
ya materializado.

Dónde sí hará falta, y conviene tenerlo escrito para cuando llegue:

- El día que una entidad exponga una relación con `@ResolveField` en vez de
  cargarla en el servicio — `Sale.customer`, `Product.category`,
  `Store.subscription`.
- Ahí, una lista de 50 elementos dispara 50 consultas y DataLoader las vuelve
  una, con caché por petición.

Mientras las relaciones se carguen en el servicio, el problema no existe.

### Un viaje menos por carga

`overview()` calculaba "hoy" con un `SELECT` a Postgres antes de lanzar el lote
de consultas. Eso costaba **un viaje en serie**: la carga del panel eran dos
etapas —esperar la fecha, después las cinco consultas— en lugar de una.

Ahora se calcula en Node con `Intl.DateTimeFormat('en-CA', { timeZone })`, que
da `YYYY-MM-DD` y usa la misma base IANA que Postgres. Verificado: ambos
devuelven la misma fecha para `America/Managua`.

Contra una base local no se nota —el viaje son décimas de milisegundo— pero
contra una base remota es la latencia de red completa, en cada carga del panel.

### Las cinco consultas van en paralelo

`overview()` las lanza con `Promise.all`, así que el tiempo total es el de la
más lenta y no la suma. Medido en local con la base vacía:

```
consoleOverview       mediana 10ms
consolePortfolio      mediana  7ms
consoleCollections    mediana  8ms
consoleGrowth         mediana  7ms
consoleTrialsEnding   mediana  6ms
```

### Índices: todavía no

Las consultas filtran por `platform_charges.period_start`, `due_date` y
`stores.created_at`, que no tienen índice. **Es deliberado.**

`platform_charges` crece una fila por tienda y por mes: quinientas tiendas
durante cinco años son treinta mil filas. Un recorrido secuencial sobre eso es
instantáneo, y un índice que no se necesita cuesta escritura y mantenimiento.

Cuando el volumen lo pida, los candidatos son `(period_start)` y
`(status, due_date)`. `platform_payments.paid_at` y
`store_subscriptions.status` ya están indexados desde el esquema inicial.

### Caché

No hay. El panel lo consulta una persona, y el dato que mira es cuánto le deben
**hoy**: servirlo de una caché de cinco minutos ahorra poco y arriesga que
registre un cobro y el número no cambie. Si algún día hay equipo de cobranza,
Redis ya está disponible y treinta segundos sobre `consoleOverview` sería lo
primero.

## Reportes de la tienda

Ocho consultas detrás de `GqlAuthGuard` + `TenantGuard` + `StoreOwnerGuard`.

| Consulta | Para |
|---|---|
| `storeReportSummary` | La portada: vendido, cobrado, fiado, utilidad, gastos y la serie diaria |
| `storeSalesBreakdown` | La misma venta por forma de pago, sucursal, persona, hora y día de la semana |
| `storeProductPerformance` | Lo que más factura, lo que más sale, lo que más deja, por categoría, y cuántos no se vendieron |
| `storeInventoryReport` | Valor de las existencias, stock bajo y lo que no rota |
| `storeCreditReport` | Fiado: saldo, mora por antigüedad y quién debe más |
| `storeCashReport` | Arqueos: diferencia por turno y por cajero |
| `storeExpensesReport` | Gastos por categoría y compras por proveedor |
| `storeSalesTrend` | Serie mensual de los últimos N meses |

### Por qué el dueño y no el vendedor

`StoreOwnerGuard`, no solo `TenantGuard`. Pertenecer a la tienda no basta para
ver la utilidad del negocio, quién vendió cuánto o a quién se le debe. Es lo que
ya decía [sales-history.md](./sales-history.md) y aquí se cumple.

### `storeUuid` es obligatorio

Es el único módulo donde lo es, y el motivo es la zona horaria: **todo lo que
agrupa por fecha convierte a `stores.timezone`**. Con el alcance abierto a
varias tiendas habría que elegir una zona para todas, y dos negocios en husos
distintos partirían el día por sitios diferentes — mal, y sin lanzar ningún
error.

Ojo: la columna es `stores.timezone`, **no** `store_settings.timezone`, que no
existe.

Eso obliga a un viaje en serie —resolver la tienda antes de poder lanzar el lote
en paralelo— que el console no paga porque su zona sale de la configuración. Es
el precio de que cada negocio cuente su propio día.

### Las reglas que dan números mal en silencio

Son las de [sales-history.md](./sales-history.md), y están todas aplicadas:

| Regla | Cómo se cumple |
|---|---|
| El día es el de la tienda | `(COALESCE(s.completed_at, s.created_at) AT TIME ZONE tz)::date` |
| `completed_at` define el día | `COALESCE(completed_at, created_at)` en todas las consultas |
| Vendió ≠ entró | `sold`, `paidOnSale`, `creditPayments` y `collected` son campos distintos |
| Las canceladas se ven pero no suman | `FILTER (WHERE status <> 'CANCELLED')` y un `cancelledCount` aparte |
| El vendedor es `created_by` | `bySeller` une contra `users` por `sales.created_by`, nunca `sale_sellers` |

Comprobado con un escenario sembrado: una venta a las **8 de la noche del 15 de
agosto en Managua** —que en UTC es el 16— cae en el día 15. Agrupando en UTC
caería en el 16 y el reporte no cuadraría con lo que se contó en la caja.

### Lo que se dice en voz alta porque el modelo no da para más

Tres cosas que la API devuelve explícitas en vez de disimularlas:

- **`profit.linesWithoutCost`.** `sale_items.cost_price_snapshot` es nullable.
  Cuando falta, la línea entra con costo cero y **la utilidad sale más alta de
  lo que es**. Se devuelve el conteo para que la pantalla lo avise.
- **La antigüedad del fiado es por cuenta, no por cargo.** El modelo guarda el
  saldo de la cuenta, no qué cargo quedó sin pagar: no hay `paid_amount` por
  movimiento. Se usa la fecha esperada más vieja mientras la cuenta siga
  debiendo, que es la regla acordada en [store-credit.md](./store-credit.md).
- **`storeInventoryReport` no acepta rango.** No hay histórico de saldos por
  fecha, así que "el inventario a fin de junio" no se puede responder sin
  inventarlo.

### Gastos y compras van contados aparte

`storeExpensesReport` los devuelve en campos separados y `operatingResult` solo
resta los gastos. El gasto se consume —luz, alquiler, transporte— y la compra es
mercadería que sigue siendo tuya, en el estante. Sumarlos haría ver una pérdida
cada mes que el negocio se abastece.

Por lo mismo `operatingResult` se llama resultado y no utilidad neta: no incluye
depreciación ni planilla que no esté registrada como gasto, y la pantalla lo
dice.

### El saldo de fiado no se filtra por sucursal

`storeCreditReport` acota por sucursal lo fiado y lo abonado del período —son
movimientos, y ocurrieron en un local— pero **no el saldo**. La cuenta de
crédito es de la tienda: verla por sucursal permitiría multiplicar el límite
fiando en cada una, que es justo el caso que el modelo evita
([store-credit.md](./store-credit.md), sección 2).

### La caja suma diferencias, no efectivo

`storeCashReport` devuelve `totalDifference`, `totalShortage` y `totalOverage`, y
**ningún total de efectivo**. Los billetes con que abre un turno son los que
dejó el anterior: sumar fondos iniciales o conteos inventa dinero que nunca
existió. Es el error clásico del reporte diario
([cash-register.md](./cash-register.md), sección 4).

Una sesión cuenta como del día en que **abrió**: un turno de seis de la tarde a
una de la mañana es una jornada, no dos.

### El rango tiene tope

366 días. La serie diaria genera una fila por día y sin tope un rango de diez
años devuelve 3.650 puntos que ningún gráfico pinta y que la pantalla descarga
igual. Un año y un día cubre "todo el año pasado".

### Rendimiento

Cada consulta lanza su lote con `Promise.all`, así que su tiempo es el de la
sub-consulta más lenta. Los índices que necesitan ya existen desde
`1755900000000-SalesHistoryIndexes` —`(store_id, completed_at)`,
`(store_branch_id, completed_at)`, `(created_by, completed_at)`— más los del
esquema inicial en `sale_items`, `inventory_movements` e `inventory_balances`.

`expenses.expense_date` y `purchases.purchase_date` **no tienen índice, y es
deliberado**: una pulpería registra decenas de gastos al mes, no millones, y un
índice que no se necesita cuesta escritura. Cuando el volumen lo pida, los
candidatos son `(store_id, expense_date)` y `(store_id, purchase_date)`.

Caché tampoco hay. El dueño abre el reporte para ver cómo va **hoy**; servirlo
de una caché de cinco minutos ahorra poco y arriesga que registre una venta y el
número no se mueva.
