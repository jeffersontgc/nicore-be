# ↩️ Devoluciones de venta

Una devolución es lo que se hace cuando el cliente trae de vuelta mercadería de
una venta que **ya se cobró**. No es una anulación: la venta ocurrió, su número
sigue en la serie y su día sigue vendido. Lo que cambia es que parte de esa
mercadería volvió, y hay que decidir a dónde va la plata.

Las tres tablas existían desde el diagrama original —`sale_returns`,
`sale_return_items`, `sale_return_payments`— y tenían cinco lectores: el motor
contable, el arqueo de caja, los informes de utilidad, el historial de la venta
y el kardex. **Ninguno escribía.** El módulo cierra ese hueco.

## Devolver no es anular

Son dos operaciones distintas y conviene no confundirlas, porque la pantalla
ofrece las dos:

| | `cancelSale` | `createSaleReturn` |
|---|---|---|
| Cuándo | La venta es **del turno abierto** | Cualquier venta cobrada, de cualquier día |
| Alcance | Toda la venta | Las líneas y cantidades que se traigan |
| Efecto en la venta | `CANCELLED` | `PARTIALLY_REFUNDED` o `REFUNDED` |
| Documento | Ninguno: se deshace | Nota de crédito `NC-…` |
| En los informes del día | Desaparece | Sigue estando, con su devolución aparte |

La regla práctica: si el vendedor se equivocó al cobrar hace cinco minutos, es
una anulación. Si el cliente vuelve mañana con el material, es una devolución.

**Facturas (`INVOICE`).** Una factura solo se anula **el mismo día**, contado en
la zona horaria de la sucursal (`coalesce(branch_settings.timezone,
stores.timezone)`), además de pedir turno abierto: un turno puede cruzar la
medianoche y aun así la factura de ayer no se anula, se **devuelve**, y eso emite
la nota de crédito `NC-…`, que apunta a la factura original por `sale_id`. La
regla no aplica a los tickets. Imprimir la nota de crédito con formato fiscal
queda pendiente (ver `dgi-nicaragua.md`).

## A dónde va la plata

Es la única decisión de fondo del módulo, y no la toma la pantalla. Si la venta
fue fiada y el cliente **todavía debe**, lo primero que hace la devolución es
bajarle la deuda; solo lo que sobra se le entrega. En orden:

1. `deuda = ` lo que sigue debiendo **de esa venta** (por cargo, no por cuenta:
   el saldo de la cuenta se atribuye a los cargos en el orden en que se
   hicieron, igual que los abonos —ver [store-credit.md](./store-credit.md)).
2. `contra la deuda = min(total devuelto, deuda)`, que se revierte con
   `CustomerCreditService.reverse(...)` anotando el número de la nota.
3. `a entregar = total devuelto − contra la deuda`. Si es cero, **no se pide
   método de pago** y no sale plata de ningún lado.
4. Si hay algo que entregar, el método es obligatorio: sin él el servicio
   responde `Quedan 340.00 por devolverle al cliente: decí con qué se le
   devuelve.`

De un contado de C$1.000 salen C$1.000; de un fiado de C$1.000 con C$700
pendientes, la deuda baja a cero y se le entregan C$300.

## En efectivo hace falta caja abierta

Si el método es efectivo, la plata sale de la gaveta, y entonces:

- Tiene que haber un turno abierto de quien está devolviendo
  (`requireOpenSession`).
- La gaveta tiene que tener el importe (`assertDrawerHas`). Es la **misma
  comprobación** que frena un retiro del dueño por encima del saldo, y vive en
  el módulo de caja porque la regla es de ahí. Sin ella se entregaban C$2.108 de
  una gaveta con un fondo de C$1.000, y el arqueo cerraba en negativo.
- Queda un `CashMovement` de tipo `REFUND` atado al `sale_return_payments`, con
  el número de la nota como referencia. El arqueo lo descuenta solo.

Por transferencia o tarjeta no se toca la gaveta y el conteo del turno no
cambia: se registra el `sale_return_payments` y ahí termina.

## Qué escribe, en una transacción

| Qué | Cuándo |
|---|---|
| `sale_returns` | Siempre. `COMPLETED`, número de la serie `CREDIT_NOTE` con prefijo `NC-` |
| `sale_return_items` | Una por línea devuelta, con su parte prorrateada |
| Movimiento de inventario | Siempre, por `InventoryPostingService.postSaleReturn`, atado al `sale_item` original para que el kardex sepa de qué venta vuelve |
| Reverso de crédito | Solo si la venta tenía saldo abierto |
| `sale_return_payments` | Solo si queda algo que entregarle |
| `CashMovement` `REFUND` | Solo si ese algo es en efectivo |
| Estado de la venta | Siempre: `REFUNDED` si ya se devolvió todo, `PARTIALLY_REFUNDED` si no |

La venta se carga `FOR UPDATE`: dos cajeros devolviendo la misma línea a la vez
se devolvían el doble de lo vendido.

### El prorrateo

El cliente manda línea y cantidad; **todo lo demás lo calcula el servidor**. Por
cada línea se toma la proporción `cantidad devuelta / cantidad vendida` y con
ella se reparten subtotal, descuento e impuesto de esa línea. Devolver 2 de 5
unidades de una línea con 10% de descuento devuelve el 40% del descuento
también: si se devolviera el precio de lista, la devolución le saldría al
cliente mejor que la compra.

El total de la nota es la suma de esas partes. Si sale cero —cantidades en
cero—, se rechaza antes de crear nada.

## El tope de lo ya devuelto

Nunca se puede devolver más de lo vendido, ni de una vez ni sumando notas. La
consulta de líneas devolvibles lleva una subconsulta acumulada de lo ya devuelto
en notas `COMPLETED`, y expone tres números por línea:

- `alreadyReturned` — lo que ya volvió en notas anteriores
- `returnable` — `vendidas − alreadyReturned`, que es el tope
- `refundPerUnit` — lo que se le devuelve por unidad, ya prorrateado

La pantalla limita el campo a `returnable` y el servicio lo vuelve a comprobar
dentro de la transacción, porque el tope puede haberse movido mientras la
pantalla estaba abierta.

## Por qué no se puede devolver

`returnableSale` responde `null` si el número no existe, y con `blockedReason`
lleno cuando existe pero no se puede:

| Estado | Qué contesta |
|---|---|
| `CANCELLED` | «Esa venta está anulada: no hay nada que devolver.» |
| `DRAFT` | «Esa venta está pausada, todavía no se cobró.» |
| Sin líneas libres | «De esa venta ya se devolvió todo.» |

El motivo lo da el servidor y no lo deduce la pantalla: si lo dedujera, un día
ofrecería el botón sobre una venta anulada.

## La contabilidad

La devolución **no asienta al momento**. Como todo lo demás —ventas, compras,
gastos, abonos— entra por `postAccountingEntries` cuando se contabiliza el
rango, en el origen `SALE_RETURN` que ya existía en `PostingService`. El asiento
revierte ingreso e impuesto, devuelve el costo al inventario y baja cuentas por
cobrar o caja según por dónde salió la plata.

Hasta que se contabilice el rango, la bodega va por delante de los libros por el
costo de lo devuelto. Es lo esperado y no un descuadre: `yarn audit:store` lo
señala si se audita una tienda con devoluciones sin contabilizar.

## La API

Detrás de `GqlAuthGuard` + `TenantGuard`, **sin `StoreOwnerGuard`**: recibir una
devolución es trabajo del vendedor, igual que cobrar. Exigir al dueño dejaría al
cliente esperando en el mostrador.

| Operación | Qué hace |
|---|---|
| `returnableSale(storeUuid, saleNumber)` | La venta y sus líneas devolvibles, o `null`. Trae `owed`, `returnedTotal` y `blockedReason` |
| `saleReturnsView(...)` | El historial paginado con los totales **del filtro** y no de la página |
| `createSaleReturn(input)` | Registra la nota. Devuelve `SuccessResponse` con el reparto explicado |

`saleReturnsView` filtra por texto, cliente, rango de fechas y dos afinados:
`cashOnly` (las que sacaron plata de la gaveta) y `againstDebtOnly` (las que
solo bajaron deuda). Los totales acompañan al filtro porque la pregunta
«¿cuánto se devolvió este mes?» no se contesta con la página.

La búsqueda de la venta acepta el número tal cual (`V-000123`), el número suelto
(`123`) o un trozo, en ese orden de preferencia: en el mostrador el cliente lee
lo que ve en el ticket, y eso no siempre incluye el prefijo.

## El mensaje

`createSaleReturn` contesta explicando el reparto, no un «listo»:

> NC-000004 por 1240.00: 700.00 bajaron la deuda y 540.00 salieron de la caja.

Es lo que el vendedor tiene que poder repetirle al cliente sin abrir otra
pantalla.
