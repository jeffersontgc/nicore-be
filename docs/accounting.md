# Contabilidad

Partida doble sobre lo que la tienda ya opera.

## El problema que resuelve

Las tablas de contabilidad existían desde el diagrama inicial —nueve entidades,
plan de cuentas jerárquico, períodos, conciliación bancaria— y **estaban
vacías**: cuatro consultas de lectura, ninguna mutación, nada que las escribiera.
Un libro que nadie llena no sirve para nada.

La decisión fue **motor de asientos más asientos manuales**. Las otras dos
opciones se descartaron por lo que dejan fuera:

| Opción | Por qué no |
|---|---|
| Solo asientos manuales | El libro arranca vacío y sigue vacío. Un contador tecleando cuatrocientas ventas al mes no va a pasar |
| Solo una vista derivada | Calcular el resultado al vuelo desde ventas y gastos no se puede desincronizar, pero no es contabilidad: no hay libro que auditar, ni cierre, ni balance |

## El motor de asientos

`PostingService` barre lo que la tienda **ya registró** y le crea su asiento.
Once orígenes:

| Origen | Asiento |
|---|---|
| `SALE` | D caja/bancos y cuentas por cobrar · C ventas e IVA por pagar · D costo de venta / C inventario |
| `SALE_RETURN` | D devoluciones e IVA por pagar · C caja/bancos o cuentas por cobrar · D inventario / C costo |
| `PURCHASE` | D inventario e IVA acreditable (o **IVA no acreditable a costo de ventas**) · C cuentas por pagar |
| `PURCHASE_RETURN` | D cuentas por pagar (total con IVA) · C inventario e IVA acreditable (o costo de ventas si no era acreditable). Solo las devoluciones con `vat_credit_status` |
| `PURCHASE_PAYMENT` | D cuentas por pagar · C caja/bancos |
| `EXPENSE` | D gasto (por línea, con la cuenta de su categoría) y **una sola línea** de IVA acreditable por gasto · C gastos por pagar. Si el IVA no es acreditable, se suma a la cuenta de cada línea |
| `EXPENSE_PAYMENT` | D gastos por pagar · C caja/bancos |
| `CREDIT_PAYMENT` | D caja/bancos · C cuentas por cobrar |
| `CASH_MOVEMENT` | D/C caja contra **partidas por clasificar** |
| `CASH_SESSION` | El faltante a gasto, el sobrante a ingreso |
| `INVENTORY_ADJUSTMENT` | La merma a gasto, el sobrante al activo |

### IVA no acreditable

El IVA de una compra o gasto es crédito fiscal solo si el documento quedó
`CREDITABLE` (`vat_credit_status`, ver [taxes.md](./taxes.md)). Si no, es un
costo: en **compras** va a `COST_OF_GOODS` («IVA no acreditable») y no a
`INVENTORY`, porque el costo del kardex sale de la recepción (sin IVA) y
capitalizarlo dejaría un residuo entre el mayor y el kardex; en **gastos** se suma
a la cuenta de cada línea. Es una decisión a confirmar con el contador (NIIF
PYMES). No se reescribe ningún asiento ya hecho.

**Devolución a proveedor (`PURCHASE_RETURN`):** nace con `vat_credit_status`; las
anteriores quedan en `NULL` y el motor no las asienta, para que barrer meses
viejos no invente asientos en períodos cerrados. Diario `COM`.

### Tres invariantes

**Ningún asiento se escribe descuadrado.** Antes de insertar se comparan cargos
y abonos **en céntimos enteros** —no en flotantes— y si no coinciden la operación
falla nombrando el documento. Un asiento descuadrado no rompe nada visible el
día que se escribe: rompe el balance tres meses después, cuando ya nadie sabe de
dónde salió.

**Cada documento se contabiliza una sola vez.** La garantía es un **índice único
parcial** sobre `(store_id, source_type, source_id)`, no un `SELECT` previo:
entre comprobar y escribir cabe otra petición, y el resultado sería el balance al
doble. El barrido es idempotente por construcción, así que relanzarlo es seguro
—y es también la herramienta de reparación—.

**El motor no menciona ninguna cuenta por su código.** Pide `SALES_REVENUE` y la
tabla `accounting_account_mappings` dice a cuál va. Así una tienda puede
renumerar su plan sin que haya que desplegar código.

### Cuatro decisiones que no se ven en la firma

**El ingreso se abona neto, sin contra-cuenta de descuentos.** No es pereza: el
POS prorratea el descuento *dentro* de cada línea y recién entonces separa el
impuesto, así que con impuesto incluido en el precio **el bruto no se puede
reconstruir** —`subtotal + descuento` no da el bruto porque la base es
`(bruto − descuento) / (1 + tasa)`—. Un par "ingreso bruto / descuento" que no
cuadra con el total del documento es peor que un ingreso neto correcto.

La aritmética de la que depende todo el motor, confirmada leyendo
`CheckoutService`: **`total = subtotal + tax_total`** y
**`paid_total + credit_amount = total`**. El `discount_total` es informativo: ya
está restado dentro de `subtotal`.

**El costo de venta va en el mismo asiento que la venta.** Es inventario
permanente: la mercadería sale del activo cuando sale de la tienda, no al final
del mes. En dos asientos, un balance a mitad de mes enseñaría inventario que ya
no está.

**El gasto se contabiliza al aprobarse, no al pagarse.** Es lo que hace que el
estado de resultados de agosto lleve el alquiler de agosto aunque se pague en
septiembre.

**Las fechas se convierten a la zona de la tienda.** Una venta de las siete de la
tarde en Managua es `01:00 UTC` del día siguiente, y `completed_at::date` sin
convertir la manda al día —y a fin de mes, al **período**— equivocado. Se usa
`(timestamp AT TIME ZONE $tz)::date` con `stores.timezone`, la misma convención
que los informes del panel. Las columnas que ya son `date` —`purchase_date`,
`expense_date`— no se convierten, y a esas consultas **no se les enlaza** el
parámetro de zona: Postgres rechaza con `42P18` un parámetro que se enlaza y no
se referencia.

### Partidas por clasificar

Una entrada o salida de gaveta sin origen conocido va contra `1109 Partidas por
clasificar`. El sistema no sabe si un retiro fue el dueño llevándose plata, un
depósito al banco o un pago que nadie registró; **inventar una cuenta sería
falsear el libro**. La cuenta de paso deja el balance cuadrado y el resumen
enseña cuánto hay pendiente de reclasificar, que es lo que obliga a hacerlo.

Solo se contabilizan los movimientos que **no** vienen de otra cosa: una venta,
un abono, una devolución o el pago de un gasto ya escribieron su asiento. De ahí
las cuatro columnas de enlace en el `WHERE`, y de ahí la columna nueva
`cash_movements.expense_payment_id` —ver la migración `AccountingPosting`—: sin
ella, el retiro que provoca pagar un gasto en efectivo era indistinguible de uno
hecho a mano, y el gasto se habría contabilizado dos veces.

## El plan de cuentas

Treinta y siete cuentas, no doscientas. La codificación es la de siempre en
Nicaragua: un dígito de grupo, dos de rubro, cuatro de movimiento. Un plan de
doscientas cuentas vacías no hace la contabilidad más correcta, hace el mayor
ilegible.

**Las cuentas de control no reciben movimientos** (`allow_manual_entries` en
falso): un cargo directo a "ACTIVO" deja el mayor sin saber en qué activo entró
la plata. **Las cuentas del sistema no se apagan ni se renumeran**: son las que
el motor busca por su enlace. El nombre sí se cambia, porque cada contador les
dice de una manera.

La activación es **idempotente**: volver a activar no duplica nada y sirve para
traer cuentas nuevas si el plan de la aplicación crece.

## Períodos y cierre

Los períodos son meses naturales y **se crean solos**. No hay pantalla de "abrir
septiembre": si el 1 de septiembre entra una venta y el período no existe, el
asiento no tendría dónde ir y la venta —que ya ocurrió— quedaría sin
contabilizar.

**El cierre no es una marca: es un asiento.** Se saldan todas las cuentas de
ingreso y de gasto contra "Resultado del período". Sin ese asiento, las ventas de
enero seguirían sumando en el resultado de febrero.

**Un período con borradores no se cierra.** Un borrador es una operación que
alguien empezó a contabilizar y no terminó; cerrar sobre él lo deja fuera del
resultado para siempre.

Tres estados: `OPEN` acepta asientos, `CLOSED` se puede reabrir —en un negocio
real aparece una factura de agosto en septiembre—, y `LOCKED` es el que ya se
declaró y no se vuelve a tocar.

El asiento de cierre lleva la fecha del **último día del período**. Consecuencia
que la pantalla explica: un balance cortado antes de ese día enseña el resultado
abierto aunque el período ya esté cerrado, y es correcto —a esa fecha lo estaba—.

## Revertir, no borrar

**El asiento original se queda en `POSTED` al revertirlo.** Es contraintuitivo y
es lo correcto: revertir no borra, añade el asiento contrario; los dos suman cero
y los dos siguen en el balance.

Marcarlo `REVERSED` parecía más expresivo y era un error de bulto que la
verificación encontró: los informes solo cuentan lo `POSTED`, así que el original
desaparecía del balance **además** de su contrapartida, y el efecto se aplicaba
dos veces —un aporte de capital de 4 000 revertido dejaba el activo 4 000 por
debajo de donde estaba antes de asentarlo—. Que está revertido se sabe por el
enlace `reversed_entry_id`, no por su estado, y así ningún informe necesita
acordarse de un caso especial.

La reversión se asienta **con la fecha de hoy** y no con la del original: si el
período del original ya se declaró, meter el contrario ahí cambiaría un mes
cerrado. "Hoy" es la fecha en la zona de la tienda (`stores.timezone`).

**Anular una venta contabilizada** (`cancelSale`) escribe el contrario de su
asiento `SALE` en la misma transacción: diario `VEN`, `source_type =
'SALE_CANCEL'`, `source_id` = id de la venta, enlazado por `reversed_entry_id`.
Si el período de hoy no está abierto, la anulación falla entera. Una venta sin
asiento no genera nada, y el contrario de una anulación no se revierte a mano. Una venta con
devoluciones (`PARTIALLY_REFUNDED`/`REFUNDED`) no se anula: se registra otra
devolución.

## Los informes

| Consulta | Qué contesta |
|---|---|
| `accountingOverview` | ¿Está activa? ¿En qué período? ¿Está al día? ¿Cuadra? Las cuatro juntas porque ninguna sirve sola |
| `journalView` | El libro diario, once filtros |
| `ledgerView` | El mayor de una cuenta, con el saldo corriendo desde el de apertura |
| `trialBalance` | ¿Cuadra? Con **las dos parejas** de columnas |
| `incomeStatement` | Venta neta, costo, margen bruto, utilidad, contra el rango anterior |
| `balanceSheet` | Activo = pasivo + patrimonio, a una fecha |

**El balance de comprobación enseña dos parejas de columnas y las dos tienen que
cuadrar**: los movimientos del rango y los saldos finales. Los movimientos pueden
cuadrar y los saldos no, si el saldo de apertura venía torcido. Y una cuenta de
activo con saldo acreedor —caja en descubierto— se presenta **en el haber**, no
neteada contra el debe: es la anomalía que un contador viene a buscar, y netearla
la esconde.

Los totales suman **solo las cuentas de detalle**. Sumar también las de control
contaría cada importe dos veces y la balanza diría que no cuadra estando
perfecta.

**El resultado del período sin cerrar suma al patrimonio en el balance general.**
Es lo que hace que la ecuación cuadre antes del cierre; sin contarlo, el activo
no igualaría al pasivo más el patrimonio.

**`hasPending` viaja con el estado de resultados y con el balance general.**
Presentar una utilidad con doscientas ventas fuera del libro y no decirlo es
enseñar un número falso con cara de exacto. El conteo de pendientes vive en
`pending-sources.ts`, en un solo sitio, para que el motor y la pantalla no puedan
discrepar.

## Conciliación bancaria

Los movimientos se **teclean del papel del banco**: es justo lo que el sistema no
sabe, y por eso hay algo que conciliar. El saldo de la cuenta se recalcula con
cada movimiento, así que el número que se compara nunca lo escribe una persona —y
por eso `openingBalance` solo se acepta en el alta—.

**Una conciliación no cierra con diferencia.** Es toda su razón de ser: darla por
terminada sabiendo que sobran cuatrocientos córdobas es guardar el problema en un
cajón, y el cajón se abre en la auditoría. Tampoco cierra con movimientos sin
marcar. Y una conciliación terminada no se cancela: es la prueba de que ese mes
cuadró.

## Lo que queda fuera

No hay depreciación automática, ni asientos recurrentes, ni cierre anual que
traslade el resultado a utilidades acumuladas —el cierre mensual lo deja en
`3103` y el traslado anual se hace con un asiento manual—. Las retenciones
de IR que hace la tienda sí se calculan y se asientan (ver abajo); las
retenciones que le hacen a la tienda (cuenta `1106`, enlace `IR_ADVANCE`) todavía
no tienen flujo.

## Retenciones de IR

Cada retención activa genera, al contabilizar, un asiento `IR_WITHHOLDING`
(fecha `withheld_on`): debe cuentas por pagar (`ACCOUNTS_PAYABLE` en compras,
`EXPENSES_PAYABLE` en gastos, con el proveedor) y haber `2104` (enlace
`IR_WITHHOLDING_PAYABLE`). Una retención anulada a mano agrega
`IR_WITHHOLDING_VOID`, el inverso fechado el día de la anulación; el original
no se toca. Anular la factura no genera VOID: la deuda se cierra por la
reversión del crédito neto. Si falta el enlace `IR_WITHHOLDING_PAYABLE`, solo
esos orígenes fallan con «Faltan enlaces contables» y el resto sigue. Las tiendas
con contabilidad ya activa deben **reactivarla** para sembrar `1106` y los dos
enlaces nuevos.

**Supuesto a confirmar con la contadora:** una devolución de compra sobre una
factura ya PAID con retención anula la retención y emite otra proporcional
(W'). La factura queda con saldo pendiente W − W' (lo que se retuvo de más ya
no corresponde) y se reabre como pendiente de pago. Es decisión de diseño, no
norma verificada.

## La auditoría

```bash
yarn audit:contabilidad   # con el servidor levantado
```

Comprueba dos cosas distintas y las dos hacen falta:

**Los libros por dentro.** Que ningún asiento esté descuadrado —contando en
céntimos enteros, igual que el motor—, que ninguna línea cargue y abone a la
vez, que ningún documento se haya contabilizado dos veces, que relanzar el
barrido no escriba de más, y que ninguna línea cargue contra una cuenta de
control.

**Que los informes digan la verdad.** Que el balance de comprobación cuadre en
**las dos parejas** de columnas y que su debe sea el de los libros; que el
balance general cumpla activo = pasivo + patrimonio; que el margen y el
resultado salgan de sus propios términos; que la utilidad del estado de
resultados sea la que el balance suma al patrimonio; y que el saldo que corre
en la última fila del mayor sea el saldo de cierre. Un informe puede estar mal
con los libros perfectos, y es el informe lo que el dueño mira.

También ejerce la reversión de punta a punta: crea un asiento, comprueba que
**no** deja crear uno descuadrado, lo contabiliza, lo revierte, y verifica que
el original **se queda en `POSTED`** —enlazado por `reversed_entry_id`— y que
el contrario se asienta con la fecha de hoy en la zona de la tienda.

Deja asientos manuales de prueba en el diario, revertidos y netos a cero. Se
limpian con `yarn seed:demo:fresh`.

### Dos cosas que salieron al escribirla

**El nombre del período dependía del entorno.** Salía de
`to_char(fecha, 'TMMonth YYYY')`, y el prefijo `TM` traduce según el `lc_time`
del **servidor de base de datos**: en la imagen oficial de Postgres es `en_US`,
así que los períodos se llamaban «August 2026» en una aplicación en español, y
el mismo código habría dado otro nombre en un servidor con otro locale. Ahora la
lista de meses está escrita en el código.

**Las fechas se veían un día antes.** No en la base: en la pantalla. La API
manda `entry_date` y los extremos del rango como medianoche UTC —son fechas, no
instantes— y el frontend las formateaba en la zona del navegador, que en
Nicaragua es UTC−6. El asiento del 1 de agosto salía «31 jul», y la misma
pantalla decía «1 ago – 22 ago» arriba y «del 31 jul al 21 ago» abajo. Ver
`post-webapp/docs/components.md`.
