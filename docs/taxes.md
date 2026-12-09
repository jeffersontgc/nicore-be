# 🧾 Impuestos

Cómo se resuelve el IVA en las ventas de una tienda.

> **Estado: completo.** Las tablas existen, el interruptor por tienda se agregó
> en la migración `1755800000000-StoreTaxEnabled` y **el cálculo está en la
> venta**: `CheckoutService.aplicarImpuestos` resuelve el impuesto línea por
> línea, extrayéndolo hacia atrás cuando es inclusivo y sumándolo al final
> cuando no. Con `tax_enabled` apagado no se calcula nada y el ticket sale sin
> ninguna línea de impuesto.
>
> Comprobado con el caso de la pulpería: dos gaseosas gravadas a C$46 y tres
> libras de arroz exentas a C$25 dan un total de C$167 con C$12 de IVA — solo el
> de lo gravado— y C$155 de subtotal.
>
> El descuento del total se **prorratea entre las líneas** antes de calcular el
> impuesto. Sin prorratearlo no se puede saber cuánto impuesto lleva cada línea
> después de descontar, y el desglose del ticket saldría mal.

## Tres preguntas, tres lugares distintos

| Pregunta | Dónde vive | Por qué ahí |
|---|---|---|
| ¿Esta tienda traslada impuesto? | `store_settings.tax_enabled` | Es el régimen fiscal, y es de la tienda entera |
| ¿Este producto lleva impuesto? | `product_variant_taxes` | Un mismo negocio vende exentos y gravados |
| ¿El precio ya lo incluye? | `taxes.is_inclusive` | Depende de si vende al detalle o al por mayor |

Separarlas importa: si el impuesto fuera una sola bandera de tienda, una
pulpería no podría vender arroz exento y gaseosa gravada, que es exactamente lo
que hace todos los días.

## 1. La mayoría de las pulperías no cobran IVA

Están en **cuota fija**: pagan una cuota mensual y no trasladan impuesto ni
emiten factura con desglose.

Para esas tiendas `tax_enabled` es `false` y el impuesto **no debe existir en la
interfaz**. Nada de una línea "IVA: C$0.00" en el ticket: un cero donde no
corresponde nada parece un fallo del sistema, y el dueño llama a preguntar.

**El valor por defecto es `false`.** El giro más común del producto no cobra
impuesto, así que encenderlo tiene que ser un acto deliberado. Al revés, una
tienda de cuota fija arrancaría cobrando de más — un error que se descubre
tarde y con el cliente enojado.

### Sin override por sucursal

`allow_credit_sales` y `cash_session_per_user` sí tienen override en
`branch_settings`, porque son preferencias de operación y una sucursal grande
puede querer algo distinto.

El régimen fiscal no. Es de la persona jurídica, y dos sucursales de la misma
tienda no pueden estar en regímenes distintos. Hacerlo configurable por sucursal
solo permitiría construir un estado imposible.

### Régimen fiscal vs `tax_enabled`

`stores.fiscal_regime` (`GENERAL` / `CUOTA_FIJA` / `NULL` = sin declarar) es lo
que la tienda **declara** ante la DGI; `tax_enabled` sigue siendo lo único que
**lee el checkout**. Las dos se mantienen coherentes con reglas, sin mover
permisos: el régimen lo declara el dueño y `tax_enabled` lo ajusta Nicore.

| Regla | Condición |
|---|---|
| R1 | `CUOTA_FIJA` ⇒ persona `NATURAL` |
| R2 | `CUOTA_FIJA` ⇒ no es agente retenedor |
| R3 | `CUOTA_FIJA` ⇒ `tax_enabled = false` (si cobra IVA, Nicore lo apaga primero) |
| R4 | `CUOTA_FIJA` ⇒ categoría `RESTO` |
| R6 | `setPlatformStoreTaxEnabled(true)` fija `GENERAL` en la misma transacción; apagarlo no toca el régimen |

`GENERAL` con `tax_enabled = false` es válido (vende solo exentos). La
migración dejó `GENERAL` donde `tax_enabled = true` y `NULL` en el resto: no se
adivina `CUOTA_FIJA`. El patrón del RUC no se cruza con el tipo de persona
(confianza media; hay extranjeros residentes): solo se sugiere.

**La tarifa de IR no se guarda ni se deriva de la persona.** La tabla
progresiva aplica por ingresos brutos anuales hasta C$12 millones, no por ser
persona natural; el 30% fijo aplica por encima. La calculará el módulo de IR
anual a partir de los ingresos del período.

**PMD**: `GRANDE` 3%, `PRINCIPAL` 2%, `RESTO` 1%; `null` si el régimen no es
`GENERAL`. Exento si `año(período) − año(inicio de operaciones) < 3` (año fiscal
enero-diciembre); sin fecha de inicio no hay exención. Reglas puras en
`src/stores/fiscal/fiscal-profile.rules.ts`.

**RUC**: 14 caracteres, `^[A-Z][0-9]{13}$` (jurídica) o `^[0-9]{13}[A-Z]$`
(natural), normalizado. Helper `src/utils/ruc.ts`.

## 2. El precio del estante ya incluye el impuesto

Es donde se rompen los puntos de venta mal hechos.

En comercio al detalle el precio que ve el cliente **ya lleva el impuesto
dentro**. Ve C$100 y paga C$100. El comprobante lo desglosa hacia atrás:

```
Subtotal    86.96
IVA 15%     13.04
Total      100.00
```

Con `is_inclusive = false` el cajero teclea 100 y el total sale **115**. El
cliente que leyó el precio en el estante discute, y tiene razón.

| Giro | `is_inclusive` |
|---|---|
| Pulpería, farmacia, ropa, calzado, restaurante | `true` — precio de estante |
| Distribuidora que cotiza al por mayor | `false` — se agrega al final |

## 3. Exentos y gravados en el mismo ticket

Lo específico de una pulpería: vende las dos cosas en la misma venta.

Arroz, frijoles, azúcar y aceite son canasta básica y van exentos. La gaseosa,
los cigarros y la cerveza van gravados. Por eso el impuesto se resuelve por
variante (`product_variant_taxes`) y lo aplicado queda por línea
(`sale_item_taxes`).

Un ticket real:

```
Arroz 1 lb        28.00      exento
Aceite 1 L        92.00      exento
Coca-Cola 1.5     45.00      grav.
─────────────────────────────────
Gravado           39.13
IVA 15%            5.87
Exento           120.00
Total            165.00
```

## Clasificación del impuesto

Cada impuesto del catálogo tiene un **tipo** (`taxes.classification`):
`GRAVADO` (tasa > 0), `EXENTO`, `EXONERADO` o `EXPORTACION` (0 %). Los tres
últimos van con **tasa 0**: la API lo valida sobre el estado resultante (en un
`updateTax` se combinan lo enviado y lo guardado) y rechaza un gravado con tasa 0
o un no gravado con tasa distinta de 0.

- **Una variante sin impuesto sigue siendo exenta.** No hace falta asignar un
  impuesto `EXENTO` a cada producto exento. Lo que sí se asigna son el exonerado
  y la exportación, que la planilla de ingresos reporta aparte.
- **El tipo se congela por línea** (`tax_classification`) en `sale_item_taxes`,
  `purchase_item_taxes` y `expense_item_taxes`, igual que el nombre y la tasa:
  cambiar el tipo de un impuesto no reescribe lo ya registrado.
- **Una línea con varios impuestos** toma el tipo por precedencia
  `GRAVADO > EXPORTACION > EXONERADO > EXENTO`.
- Migración: tasa > 0 → `GRAVADO`, tasa 0 → `EXENTO`. Reimprimir una factura
  vieja con un impuesto de tasa 0 la pasa de «gravado» a «exento».

## Desglose en la factura

`saleDocument` calcula al leer, por el tipo congelado en la línea (sin filas de
impuesto = `EXENTO`):

- `taxableBase` (`GRAVADO`), `zeroRatedBase` (`EXPORTACION`), `exemptBase`
  (`EXENTO`, incluye «sin impuesto») y `exoneratedBase` (`EXONERADO`):
  `taxableBase + zeroRatedBase + exemptBase + exoneratedBase = sales.subtotal`.
- `taxes[]` = `sale_item_taxes` **solo `GRAVADO`**, agrupado por
  (`tax_name`, `tax_rate`), con su base y su monto.
- `showsTaxBreakdown = taxTotal > 0 || régimen GENERAL`: una tienda de cuota fija
  nunca imprime «IVA C$0.00» y su factura es simplificada (solo total). Una tienda
  sin régimen declarado solo emite ticket.

Limitación vigente: con varias tasas por línea, Σ `taxes[].amount` puede diferir
0,01 de `taxTotal` por el redondeo por parte.

## IVA de compras y gastos (crédito fiscal)

El IVA de una compra o gasto sale **del catálogo**, no se teclea. Cada línea manda
`taxUuids`; el servidor calcula `round2(base × tasa)` **sobre la base sin IVA**
(el papel del proveedor la trae aparte; el `is_inclusive` del impuesto es del
precio de estante y aquí no se usa) y escribe `purchase_item_taxes` /
`expense_item_taxes` con el snapshot de nombre, tasa y tipo.

- **Compras:** sin `taxUuids` se usan los impuestos activos de la variante
  (ninguno si el proveedor es de cuota fija); `[]` = sin impuesto. **Gastos:**
  sin `taxUuids` = sin impuesto (no hay variante de la que heredar).
- **El IVA es decisión por línea**, no por categoría: la exención es por
  producto (algunos medicamentos exentos, otros como vitaminas al 15 %; el
  proveedor marca con `*` los que llevan IVA). Cambiar la línea no cambia el
  producto.
- **Ajuste de redondeo:** `taxAdjustment` por documento, |x| ≤ C$1,00
  (`MAX_VAT_ROUNDING_ADJUSTMENT`), solo si hay IVA gravado; se suma a la fila
  `GRAVADO` de mayor monto. Mantiene `Σ item_taxes = item.tax_amount` y
  `total = subtotal + tax_total`. Se guarda en `tax_adjustment`.
- **¿Es acreditable?** Se decide por documento al escribirlo y queda congelado en
  `vat_credit_status`. Precedencia: `NO_VAT` (IVA 0) → `STORE_NOT_CREDITING`
  (tienda sin `tax_enabled` o `CUOTA_FIJA`) → `SUPPLIER_CUOTA_FIJA`
  (`suppliers.fiscal_regime`; nulo = no es cuota fija) → `NO_VALID_SUPPLIER_RUC`
  (snapshot vacío o inválido según `utils/ruc.ts`) → `MISSING_DOCUMENT_NUMBER` →
  `CREDITABLE`. Si después se corrige el RUC del proveedor, las compras ya
  registradas no se recalculan; el gasto en borrador sí, en cada guardado.
- **Datos del papel:** `supplier_invoice_date` / `vendor_document_date` (fecha de
  emisión, ≤ fecha de registro; si falta se usa la de registro) y snapshot de RUC
  y nombre del emisor (`supplier_tax_id`/`supplier_name`,
  `vendor_tax_id`/`vendor_name`; en gastos se pueden teclear: luz, agua o
  teléfono sin proveedor registrado).
- **Asientos:** acreditable → `VAT_RECEIVABLE`; no acreditable → costo
  (`COST_OF_GOODS` en compras; en gastos, la cuenta de cada línea). Ver
  [accounting.md](./accounting.md).
- **Devoluciones de compra:** el IVA sale de las tasas de la línea original
  (`purchaseUuid`) o de la variante; el estado de crédito se hereda de la
  compra. La deuda con el proveedor baja por el total con IVA.
- **Anexo «Crédito Fiscal IVA»:** `vatCreditAnnex(storeUuid, year, month)` (solo
  dueño) devuelve las filas A-H de compras y gastos `CREDITABLE` del mes
  (por `purchase_date`/`expense_date`) y los totales. El export a Excel es el
  paso 5.
- **Prorrata (art. 121): deuda.** La fórmula y la periodicidad no están
  confirmadas y aplicarla exige marcar qué compras son «comunes».

## Cómo se le pregunta al dueño

Un dueño de pulpería no sabe qué significa "inclusivo". No se le pregunta eso.

> **¿El precio que ponés en el estante es lo que paga el cliente?**

Es la misma pregunta en su idioma, y la contesta sin dudar.

## Qué NO hace el sistema

**No decide qué productos están exentos.** Esa lista la fija la ley, cambia con
el tiempo, y equivocarse le trae un problema al dueño, no a nosotros. El sistema
deja que él marque qué lleva impuesto; cuáles son se lo dice su contador.

Por lo mismo, **no se precarga una lista de exentos** al dar de alta una tienda.
Un dato legal precargado se convierte en verdad para quien lo recibe.

## Tablas

| Tabla | Contenido |
|---|---|
| `store_settings.tax_enabled` | Si la tienda traslada impuesto |
| `taxes` | Los impuestos de la tienda: código, nombre, `rate`, `is_inclusive`, `classification` |
| `product_variant_taxes` | Qué impuesto lleva cada variante |
| `sale_items.tax_amount` | Impuesto de la línea |
| `sale_item_taxes` | Desglose por impuesto de cada línea (con `tax_classification`) |
| `purchase_item_taxes` · `expense_item_taxes` | Lo mismo para compras y gastos |
| `store_settings.default_tax_id` | El que se propone al dar de alta un producto |

## Mantener el impuesto

Se administra en **Configuración → Catálogos → Impuestos**: nombre, código, tasa
y si va incluido en el precio.

**Cambiar la tasa no reescribe nada.** `sale_item_taxes` guarda `tax_name` y
`tax_rate` de la venta, no una referencia a la tasa de hoy, así que subir el IVA
del 15 % al 16 % cambia lo que se cobra de aquí en adelante y deja intacta cada
venta anterior. La pantalla lo dice antes de guardar y el mensaje lo repite.

**La tasa va en fracción en la API** —el 15 % es `0.15`— y **en porcentaje en la
pantalla**, que traduce. No es un capricho: pedirle al dueño que escriba `0.15`
invita al error de un cero de más, y en un impuesto ese error se paga. Es el
mismo tropiezo que una vez hizo que el seeder guardara `15` y dividiera todos los
subtotales por dieciséis.

**El impuesto por defecto de la tienda ya se aplica.** Una variante nueva sin
impuestos declarados se lleva el de `store_settings.default_tax_id`, si hay uno
activo. Solo en el alta: en una edición, no declarar impuestos significa
dejarlos como estaban.

Un impuesto **no se borra**: se retira. Y el que está marcado como el de la
tienda no se puede retirar sin elegir otro antes. Ver
[store-catalogs.md](./store-catalogs.md).
