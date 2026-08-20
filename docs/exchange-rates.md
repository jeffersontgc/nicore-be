# 💱 Monedas y tasas de cambio

## El problema que resuelve

El esquema original guardaba una columna `exchange_rate` suelta en `sales`, `purchases`, `purchase_orders` y `expenses`, con valor por defecto `1`. Cada documento llevaba su tasa tecleada a mano, sin fuente de verdad ni histórico consultable.

En un mercado con deslizamiento cambiario —el córdoba nicaragüense se desliza y el BCN publica una tasa distinta cada día— eso tiene tres consecuencias prácticas: alguien teclea el número en cada venta, nadie puede auditar qué tasa se aplicó ni por qué, y la contabilidad multimoneda no cuadra al cierre del período.

El módulo `exchange-rates` es esa fuente de verdad.

## Modelo

### `currencies`

Catálogo ISO 4217. Es **global, no por tienda**: el código de una moneda es universal.

| Columna | Notas |
|---|---|
| `code` | ISO 4217 de 3 letras, único. Es la clave que referencian las tasas |
| `name`, `symbol` | Para presentación |
| `decimal_digits` | No todas las monedas usan dos decimales; el yen no usa ninguno. Determina el redondeo de las conversiones |
| `is_active` | Permite retirar una moneda sin borrar su histórico |

La migración inserta `NIO`, `USD` y `EUR`. El resto se dan de alta por API.

### `exchange_rates`

Una fila por par de monedas, fecha y fuente.

| Columna | Notas |
|---|---|
| `store_id` | **Nulo = tasa global** (la oficial del país). Con valor, es la tasa propia de un negocio |
| `from_currency_code` / `to_currency_code` | Referencian `currencies.code` con `ON DELETE RESTRICT` |
| `rate` | `numeric(18,6)`. Cuántas unidades de destino equivale una de origen |
| `rate_date` | La fecha a la que aplica, no cuándo se capturó |
| `source` | `OFFICIAL`, `COMMERCIAL`, `MANUAL`, `API` |

La distinción entre tasa global y de tienda no es teórica: los negocios en Nicaragua venden al público con una tasa propia, algo distinta de la oficial del BCN, pero la contabilidad y los reportes fiscales deben usar la oficial. El modelo permite guardar ambas y elegir según el caso.

### Restricciones

Dos **índices únicos parciales** en lugar de uno normal:

```sql
UNIQUE (from, to, rate_date, source) WHERE store_id IS NULL
UNIQUE (store_id, from, to, rate_date, source) WHERE store_id IS NOT NULL
```

El motivo es que en Postgres `NULL` nunca es igual a `NULL`: un índice único corriente sobre `store_id` dejaría duplicar libremente todas las tasas globales sin que la base lo impidiera.

Además, dos `CHECK`: la tasa debe ser positiva y las monedas del par distintas.

## Resolución de una tasa

`resolveRate()` no hace una búsqueda exacta, porque la fecha exacta casi nunca existe. Busca en este orden:

1. Tasa propia de la tienda para esa fecha.
2. Tasa global para esa fecha.
3. **La más reciente anterior a esa fecha.** Los bancos centrales no publican fines de semana ni feriados, así que pedir la tasa de un domingo es lo normal, no un caso raro.
4. **La inversa del par contrario.** Registrar `NIO→USD` no debería obligar a registrar también `USD→NIO`.

Si nada aplica, lanza `NotFoundException` con un mensaje que dice qué par y qué fecha faltan.

El resultado (`ResolvedExchangeRate`) devuelve la tasa **y de dónde salió**:

| Campo | Para qué |
|---|---|
| `effectiveDate` | Fecha de la tasa aplicada, que puede no ser la pedida |
| `isExactDate` | `false` si se arrastró una anterior |
| `isInverted` | `true` si se calculó como `1/rate` del par contrario |
| `isStoreRate` | `true` si vino de la tasa propia y no de la oficial |
| `source` | Cuál de las cuatro fuentes |

Esto importa: quien factura necesita poder justificar por qué se aplicó la tasa del viernes a una venta del domingo.

Convertir una moneda a sí misma devuelve `1` sin consultar la base.

## API

```graphql
# Histórico paginado, con filtros por par, tienda, fuente y rango de fechas
query { exchangeRates(page: 1, take: 20, fromCurrencyCode: "USD", toCurrencyCode: "NIO") {
  total data { uuid rate rateDate source store { uuid name } }
} }

# Catálogo de monedas activas
query { currencies { code name symbol decimalDigits } }

# Tasa aplicable a una fecha (con respaldo)
query { exchangeRate(from: "USD", to: "NIO", date: "2026-08-09", storeUuid: null) {
  rate effectiveDate isExactDate isInverted isStoreRate source
} }

# Conversión de un importe, redondeada según los decimales de la moneda destino
query { convertCurrency(amount: 100, from: "USD", to: "NIO", date: "2026-08-09") {
  amount convertedAmount appliedRate { rate effectiveDate }
} }

# Registrar o corregir una tasa
mutation { registerExchangeRate(input: {
  fromCurrencyCode: "USD", toCurrencyCode: "NIO",
  rate: 36.85, rateDate: "2026-08-07", source: OFFICIAL
}) { status uuid message } }
```

`registerExchangeRate` es **idempotente**: reenviar el mismo par, fecha y fuente actualiza la fila en lugar de duplicarla. Importar dos veces la publicación del día no ensucia el histórico, y corregir un dato mal tecleado sobrescribe.

## Las consultas de la pantalla

`RateViewsService` sirve `/tipo-de-cambio` con cuatro consultas. Va en SQL plano
como el resto de los módulos, y aquí hay una razón extra: la variación de cada
fila sale de comparar con la anterior del **mismo par, la misma fuente y el
mismo dueño**, y eso es una función de ventana. Calcularlo en el cliente
obligaría a traerse la serie entera para pintar una página de treinta filas.

| Consulta | Qué contesta |
|---|---|
| `ratesView(...)` | El histórico con nueve filtros. Cada fila con `previousRate`, `change` y `daysSincePrevious`; la vista con el piso, el techo y el promedio de todo el filtro |
| `rateSummary(from, to, days)` | La oficial y la comercial vigentes, el `spread`, `missingToday`, `changeInRange` y la `series` del gráfico |
| `ratePairs(...)` | Los pares con tasa registrada, para el selector |
| `currencyOptions(...)` | Las monedas del catálogo, marcando la de la tienda |

Cinco decisiones que no se ven en la firma:

- **`PARTITION BY … , r.store_id`.** Sin el `store_id` en la partición, la
  comercial de la tienda se compararía con la oficial global y la variación
  saldría inventada.
- **`missingToday` es el dato central de la pantalla.** Con el córdoba
  deslizándose todos los días, operar con la tasa de la semana pasada cuesta
  plata en cada cambio, y esa pérdida no aparece en ningún informe: se diluye en
  el margen de cada venta en dólares.
- **Los días se restan en SQL.** `rate_date` llega a JavaScript como fecha a
  medianoche UTC, y restarla con la zona de Nicaragua (UTC−6) corre el resultado
  un día entero. Mismo motivo en `daysSincePrevious` y en `daysSinceLast`.
- **Cada consulta lleva sus propios parámetros.** La de las vigentes no usa el
  rango de días y la del rango no usa el alcance de tiendas —filtra
  `store_id IS NULL`—, y Postgres rechaza con `42P18` un parámetro que se enlaza
  pero no se referencia.
- **El alcance no es negociable.** Una tasa con tienda solo se ve si esa tienda
  está en el alcance; las globales las ve cualquiera, porque la publicación
  oficial no es información de un negocio concreto.

## Borrar una tasa

`deleteExchangeRate` lleva `StoreOwnerGuard` y **solo alcanza a las de la
tienda**. La publicación oficial la comparten todas: si una tienda pudiera
borrarla, la quitaría de las demás. Una oficial mal capturada se corrige
registrándola otra vez, que el alta sobrescribe por par, fecha y fuente.

Es un borrado duro y no un apagado lógico, y es seguro por lo que dice la
sección siguiente: los documentos ya emitidos congelan su propia
`exchange_rate`. Lo que se pierde al borrar es la referencia para las
conversiones nuevas de ese día, no el valor de nada ya emitido.

## Relación con los documentos existentes

Las columnas `exchange_rate` de `sales`, `purchases`, `purchase_orders` y `expenses` **se conservan**, y es deliberado: son la fotografía de la tasa aplicada al emitir el documento. Un documento fiscal no puede cambiar de valor porque la tasa se corrija después.

El flujo previsto cuando se implemente la lógica de negocio es: al crear el documento se consulta `resolveRate()` y el valor obtenido se copia en su columna `exchange_rate`. La tabla es la fuente; la columna, el registro histórico inmutable.

## Lo que queda fuera

No hay importación automática desde el BCN ni desde ningún proveedor externo. La fuente `API` existe en el enum para cuando se añada, pero hoy las tasas se cargan por la mutación. Un job de BullMQ que consulte la publicación diaria es el siguiente paso natural.
