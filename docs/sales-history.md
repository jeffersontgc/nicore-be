# 📅 Historial de ventas

El módulo que le muestra al dueño qué pasó en su negocio, bajando de mes a día,
de día a persona, y de persona a la venta.

> **Estado: reglas fijadas, índices creados** (migración
> `1755900000000-SalesHistoryIndexes`) **y aplicadas en los reportes de la
> tienda** (`src/dashboards/`, ver [dashboards.md](./dashboards.md)).
>
> Lo que sigue pendiente es el **recorrido de detalle** —del día a la persona y
> de la persona a la venta—: los reportes agregan, pero todavía no dejan abrir
> el ticket. Las reglas son las mismas cuando se escriba.
>
> Este documento existe para que no haya que volver a discutir las reglas. Tres
> de ellas dan números equivocados **sin lanzar ningún error**.

## El recorrido

```
Tarjetas de meses con actividad
        └─ click → días de ese mes con movimiento
                └─ click → desglose del día
                        └─ por persona (y por turno, si está habilitado)
                                └─ click → las ventas de esa persona, en detalle
```

## Regla 1 · La fecha se agrupa en la zona horaria de la tienda

**Es la que da números mal en silencio.**

Postgres corre en UTC y Nicaragua es UTC−6. Un ejemplo real de esta base:

```
Postgres:  2026-08-16 05:48 UTC
Managua:   2026-08-15 23:48
```

Agrupar por día en UTC manda **toda venta posterior a las 6 de la tarde al día
siguiente**. Una pulpería que cierra a las 8 o 9 vería un tercio de su jornada
en la fecha equivocada, y sus totales no cuadrarían con lo que contó en la caja.
No hay excepción ni advertencia: solo el reporte mal.

Toda consulta de este módulo agrupa así, leyendo la zona de la tienda:

```sql
(s.completed_at AT TIME ZONE st.timezone)::date AS dia
```

La columna es **`stores.timezone`**, que trae `America/Managua` por defecto.
`store_settings` no tiene zona: la de la sucursal existe (`branch_settings.
timezone`, nullable) pero no se usa aquí — el reporte es del negocio.

## Regla 2 · `completed_at` define el día

`completed_at` es el momento en que se movió el dinero. `created_at` es cuando
se abrió el ticket. Una venta empezada a las 11:55 PM y cobrada a las 12:05 AM
pertenece al día en que se cobró.

```sql
COALESCE(s.completed_at, s.created_at)
```

El respaldo es para ventas sin completar, que no deberían sumar pero sí
aparecer.

Lo importante no es cuál se elige, sino que **sea la misma en todas las
pantallas**. Si el desglose del día usa una y el cierre de caja usa otra, los
números no cuadran y nadie sabe cuál está mal.

## Regla 3 · "Vendió" y "entró" son dos números distintos

Un día puede cerrar con C$5.000 vendidos y C$3.000 en efectivo, porque C$2.000
se fiaron. Y al día siguiente entrar C$800 de abonos que no son venta de ese día.

**Si la tarjeta muestra un solo número, el dueño lo va a leer mal.** Van dos:
*vendido* y *cobrado*.

Es la misma distinción de [cash-register.md](./cash-register.md): los flujos
suman, los saldos no.

### Las tres corrientes

| Corriente | Tabla | Filtro | Suma a |
|---|---|---|---|
| Ventas, incluidas las fiadas | `sales` | `status` no `CANCELLED` ni `DRAFT` | Vendido |
| Abonos a fiado | `customer_credit_transactions` | `transaction_type = 'PAYMENT'` | Cobrado |
| Devoluciones | `sale_returns` | — | Resta de ambos |

Las canceladas **se muestran pero no suman**: esconderlas hace que el dueño
cuente tickets y no le dé.

## Numeración: ticket y factura

Cada venta cobrada lleva un número por sucursal, de la tabla `document_sequences`
(`DocumentSequencesService.next`, una sola sentencia, dentro de la transacción de
la venta: un rollback no deja huecos).

| Documento | `document_type` | Número | Cuándo |
|---|---|---|---|
| Ticket | `RECEIPT` | `V-000123` | Por defecto |
| Factura | `INVOICE` | `A-000001` (`<serie>-` + 6 dígitos) | `createSale` con `issueInvoice: true` |
| Pausada | `RECEIPT` (`DRAFT`) | `PAUSA-xxxxxxxx` | `parkSale`; no consume número |

- **La serie vive en la sucursal** (`store_branches.invoice_series`, 1 a 5 letras o
  números en mayúsculas; `V`, `NC` y `PAUSA` reservadas; única por tienda aunque
  la sucursal se borre). Se edita con `updateBranch` y **queda fija desde que se
  emite la primera factura** (existe la fila `document_sequences` `INVOICE`); el
  cobro lee la serie con `FOR SHARE` y `updateBranch` bloquea con `FOR UPDATE`,
  así no se cruzan.
- **La autorización DGI** (número y fecha) también es de la sucursal, siempre
  editable y opcional: si falta, la factura sale sin ella. La venta guarda una
  **copia** (`sales.invoice_series`, `dgi_authorization_*`) para que la
  reimpresión muestre la autorización con la que se emitió.
- **Quién puede facturar** (`InvoiceIssuerService`, usado por `posInvoicing` y por
  el cobro): régimen fiscal declarado, RUC válido de la tienda, razón social y serie
  de la sucursal. Si falta algo se rechaza **la factura**, no la venta, y no se
  reserva número.
- **Copia del cliente**: `sales.customer_name` y `customer_tax_id` se escriben en
  toda venta cobrada. Manda lo tecleado (`customerTaxId` se normaliza y valida;
  `customerName` se recorta); si no, la ficha del cliente registrado (su RUC solo
  si es válido). Hay RUC sin nombre → error. El RUC tecleado no se guarda en la
  ficha del cliente.
- **Anulada**: conserva su número y queda `CANCELLED`; el comprobante imprime
  ANULADA. El número no se reutiliza.
- **Lectura del comprobante**: `saleDocument(storeUuid, uuid)` y
  `posInvoicing(storeUuid, branchUuid)` (ver `api.md`).

## Regla 4 · El vendedor es `created_by`, no `sale_sellers`

Hay dos campos que parecen lo mismo y no lo son:

| Campo | Qué es | Para el historial |
|---|---|---|
| `sales.created_by` | Quién registró la venta en el terminal | ✅ |
| `sale_sellers` | A quién se le acredita para comisión | ❌ |

`sale_sellers` tiene `allocation_percentage`: una venta puede repartirse 60/40
entre dos personas. Armar el desglose con eso rompe de dos formas —**la suma de
las personas deja de dar el total del día**, y una tienda sin comisiones no
tiene ni una fila, así que la pantalla sale vacía—.

`created_by` es `NOT NULL` y siempre está.

## Regla 5 · El turno es opcional; la persona no

| Configuración | Desglose por persona | Desglose por turno |
|---|---|---|
| `cash_session_per_user = true` | Sí | Sí — Juan de 7 a 2, María de 2 a 9 |
| `cash_session_per_user = false` | Sí | No hay turnos que separar |

El desglose por persona sale de `sales.created_by` y funciona siempre. El de
turno sale de `cash_register_sessions` y solo tiene sentido con la opción
encendida. Ver [cash-register.md](./cash-register.md).

## Índices

Ninguna de estas tablas tenía índice sobre una fecha: el listado de meses
recorría la tabla entera de ventas.

| Índice | Para |
|---|---|
| `idx_sales_store_completed` | Meses y días de una tienda |
| `idx_sales_branch_completed` | Lo mismo filtrando por sucursal |
| `idx_sales_created_by_completed` | El desglose del día por persona |
| `idx_credit_tx_branch_created` | Los abonos del día |
| `idx_sale_returns_store_created` | Las devoluciones del día |

## Lo que el dueño ve en cada nivel

**Tarjeta de mes** — vendido, cobrado, número de ventas, y cuánto quedó fiado.

**Día** — lo mismo, más las formas de pago y el desglose de impuesto si
`tax_enabled` está encendido.

**Persona** — sus ventas, su total, y si hubo turno, su diferencia de caja.

**Venta** — el ticket completo: líneas, cantidades, descuentos, impuesto, formas
de pago, y si fue fiada, a quién.

## Alcance

Las consultas van acotadas por `TenantScope` como todo el resto: el dueño ve sus
tiendas, el vendedor la suya. Ver [multi-tenant.md](./multi-tenant.md).

Un vendedor no debería ver el historial completo del negocio — eso es del dueño.
Cuando se implemente, la pantalla va detrás de `StoreOwnerGuard`.
