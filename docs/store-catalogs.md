# 🏷️ Los catálogos de la tienda

Impuestos, listas de precios y formas de cobro: con qué se cobra, con qué
impuesto y con qué precios.

Los tres existían en la base desde el diagrama original y **casi no tenían
API**: solo `createTax` y tres consultas de lectura. No se podía corregir el
nombre de un impuesto, cambiar una tasa, dar de alta una forma de cobro ni
retirar nada. Un negocio que empieza a aceptar transferencias tenía que pedirlo
por teléfono.

## Nada se borra, se retira

Es la regla que gobierna las tres pantallas. Ocho tablas apuntan a cada
catálogo:

| Catálogo | Quién lo referencia |
|---|---|
| `taxes` | `sale_item_taxes`, `purchase_item_taxes`, `product_variant_taxes`, `store_settings`, `branch_settings` |
| `price_lists` | `sales`, `sales_orders`, `sales_quotes`, `customers`, `price_list_items`, `product_price_history`, `store_settings`, `branch_settings` |
| `payment_methods` | `sale_payments`, `sale_return_payments`, `purchase_payments`, `expense_payments`, `store_settings`, `branch_settings` |

Una venta de hace tres meses sabe con qué impuesto se cobró y con qué se pagó.
Borrar la fila dejaría esa venta sin poder explicarse. `is_active = false` la
saca de donde se elige y deja lo registrado en paz.

Por eso cada fila de la pantalla enseña **cuánto se usa** —variantes, líneas
vendidas, cobros, clientes—: es lo único que contesta si retirar algo va a
doler, y sin ese número el dueño solo puede adivinar.

## Cambiar una tasa no reescribe la historia

`sale_item_taxes` guarda `tax_name` y `tax_rate` **de la venta**, no una
referencia a la tasa de hoy. Subir el IVA del 15 % al 16 % cambia lo que se
cobra de aquí en adelante y no toca ni una venta anterior. La pantalla lo dice
antes de guardar, con el número de líneas que hay detrás, y el mensaje de
respuesta lo repite: «IVA queda en 16 %. Las ventas ya cobradas no cambian.»

Es lo contrario de lo que pasa con la zona horaria de la tienda, que sí
reinterpreta el pasado — ver [store-config.md](./store-config.md).

## Tres candados, y por qué

| Candado | Razón |
|---|---|
| El **tipo** de una forma de cobro no se cambia | El arqueo de un turno ya cerrado calcula lo que entró por tarjeta y por transferencia uniendo al `type` **actual** del método (`cash-sessions.service.ts`). Cambiar una transferencia a efectivo reescribiría arqueos de hace meses. Si quedó mal, se retira y se crea otra |
| No se puede dejar la tienda **sin ninguna forma de cobro activa** | Sin al menos una, el punto de venta no puede cobrar nada. Es el mismo agujero que hacía que una tienda recién dada de alta no pudiera vender, y desde la pantalla se volvería a abrir con tres clics |
| La **lista de siempre** no se retira ni se desmarca | Una tienda sin lista por defecto no sabe con qué precio vender. Para cambiarla se marca otra, y la anterior deja de serlo sola, en la misma transacción |

El del tipo va donde de verdad cierra: **`UpdatePaymentMethodInput` no declara
el campo**. Un `if` en el servicio se quita de un descuido; un campo que no
existe en el esquema no se manda.

## `requiresReference` ahora manda

`payment_methods.requires_reference` estaba en la tabla y **no lo leía nadie**:
se podía cobrar una transferencia sin número y después no había con qué buscarla
en el estado del banco.

Ahora `CheckoutService.resolvePayments` lo comprueba: con el interruptor
encendido, la venta no se cierra sin el número, y contesta «Transferencia
necesita el número de la operación para poder encontrarla después.» El efectivo
lo tiene apagado y sigue cobrando sin él.

## `allowsChange` no se edita, se deriva

La columna existe, pero el vuelto **ya lo decide el tipo**: `CheckoutService`
frena cualquier pago por encima del total que no venga en efectivo —«Solo se
puede dar vuelto del efectivo»— y esa regla llevaba tiempo funcionando. Un
interruptor que duplica una regla ya escrita solo sirve para que las dos digan
cosas distintas algún día, así que el alta lo pone sola (`type === CASH`) y la
pantalla lo enseña sin dejarlo tocar.

## El impuesto por defecto

`store_settings.default_tax_id` también estaba muerto. Se podía dejar la tienda
configurada con su IVA y dar de alta cien productos sin ninguno; el faltante no
se nota hasta que se cobra de menos.

Ahora `ProductsWriteService` se lo pone a una variante nueva **cuando no se
declara ninguno**. Solo en el alta: en una edición, no declarar impuestos
significa dejarlos como estaban, y quitar uno a mano no puede deshacerse solo en
el siguiente guardado. Se elige desde la pestaña de impuestos, con
`updateStoreSettings { defaultTaxUuid }`.

### Lo que sigue sin conectar

Dicho para que nadie lo tome por hecho:

- **`store_settings.default_payment_method_id`** — nadie lo escribe ni lo lee.
  El punto de venta no preselecciona nada. Por eso la pantalla **no** enseña un
  chip de «por defecto» en las formas de cobro: sería anunciar un ajuste que no
  existe.
- **`price_lists.is_default`** — la pantalla lo mantiene coherente (siempre hay
  exactamente una marcada), pero **ninguna lógica de precios la consume
  todavía**: el punto de venta cobra el precio de la variante. La lista de
  precios es hoy un catálogo que se administra, no un mecanismo que decida
  cuánto se cobra.
- **`store_settings.cash_session_per_user`** — ver
  [store-config.md](./store-config.md).

## La API

Detrás de `GqlAuthGuard` + `TenantGuard` + **`StoreOwnerGuard`**: con qué se
cobra en el mostrador no es decisión de quien está cobrando. La consulta
`paymentMethods` sigue abierta a la tienda —el punto de venta la necesita para
pintar los botones— y solo la escritura pide dueño.

| Operación | Qué hace |
|---|---|
| `storeCatalogs(storeUuid)` | Los tres catálogos con su uso, en una consulta |
| `createTax` · `updateTax` · `setTaxActive` | El impuesto. La tasa va en **fracción**: el 15 % es `0.15`. Lleva `classification` (`GRAVADO` por omisión; exento, exonerado y exportación exigen tasa 0 y gravado exige tasa > 0, sobre el estado resultante) |
| `createPriceList` · `updatePriceList` · `setPriceListActive` | La lista. La primera de una tienda queda como la de siempre |
| `createPaymentMethod` · `updatePaymentMethod` · `setPaymentMethodActive` | La forma de cobro. Sin `type` en el update |

Los tres van en una consulta y no en tres porque se ven juntos: la pantalla los
enseña en tres pestañas, y pedirlos por separado obligaría a decidir qué hacer
cuando una de las tres respuestas falla y las otras dos llegan.

Todas las escrituras **quedan en la auditoría**, a diferencia del alta rápida de
`CatalogSetupService`. La diferencia no es de gusto: cambiar una tasa o retirar
una forma de cobro cambia cuánto y cómo se le cobra al cliente desde ese
momento, y eso hay que poder explicarlo después.

## Un detalle de la base

No hay `UNIQUE (store_id, code)` como *constraint* en `taxes` ni en
`payment_methods` —`price_lists` sí lo tiene, como índice único declarado en la
entidad—. Los servicios comprueban el choque a mano para poder contestar «Ya hay
otro impuesto con el código IVA» en vez de un `23505` crudo. Si algún día se
añade la restricción, la comprobación se queda igual: sirve para el mensaje.
