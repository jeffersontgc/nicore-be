# Comisiones

Se ganan **al cobrar**, no al vender.

## La decisión que lo define todo

Había tres formas de decidir cuándo una comisión está ganada:

| Cuándo | Por qué no / por qué sí |
|---|---|
| Al vender | Paga comisión por plata que puede no entrar nunca. Una venta al fiado que el cliente no honra deja al negocio pagando dos veces: la mercadería y la comisión |
| Al cerrar el mes | Simple de calcular y opaco de explicar. El vendedor no puede saber qué le van a pagar hasta que se lo dicen |
| **Al cobrar** ← | La comisión entra a medida que entra el dinero. Si el cliente nunca paga, la comisión es cero; si devuelve, se descuenta en proporción |

Todo lo demás del módulo sale de esa elección.

## El motor

`CommissionEngineService` no calcula "la comisión de esta venta": calcula
**cuánto debería estar devengado a día de hoy** y escribe la diferencia con lo
que ya hay.

```
Venta al fiado 10 000, comisión 5 %
Al vender      objetivo 0     devengado 0     → no escribe nada
Abona 4 000    objetivo 200   devengado 0     → asiento de +200
Abona 6 000    objetivo 500   devengado 200   → asiento de +300
Devuelve 2 000 objetivo 400   devengado 500   → asiento de −100
```

**Es un registro que solo crece.** Nunca se edita una comisión existente: se
añade la parte nueva, o un ajuste en negativo. Así una comisión ya aprobada no
cambia de importe a espaldas de nadie, y la lista se puede leer como lo que es —
un historial de por qué se debe lo que se debe.

**Volver a calcular es seguro.** Sin cambios en lo cobrado, el barrido no
escribe nada. Es también la herramienta de reparación cuando alguien arregla un
plan mal configurado.

### Cuánto está cobrado

```
cobrado = paid_total + (credit_amount − lo_que_sigue_abierto)
```

`lo_que_sigue_abierto` sale de la cuenta de crédito del cliente con la misma
atribución FIFO que usa la pantalla de fiado: los abonos van tapando los cargos
más viejos primero. **Es la misma definición en los dos sitios a propósito** — si
la comisión y el fiado discreparan sobre cuánto se ha cobrado de una venta, uno
de los dos números sería mentira y nadie sabría cuál.

### A quién se le atribuye una venta

```sql
atribucion AS (
  SELECT s.id AS sale_id, ss.employee_id, coalesce(ss.allocation_percentage, 100) AS pct
    FROM sales s JOIN sale_sellers ss ON ss.sale_id = s.id WHERE s.store_id = $1
  UNION ALL
  SELECT s.id, eu.employee_id, 100
    FROM sales s JOIN employee_users eu ON eu.user_id = s.created_by
   WHERE s.store_id = $1
     AND NOT EXISTS (SELECT 1 FROM sale_sellers x WHERE x.sale_id = s.id)
)
```

Con vendedor explícito, manda `sale_sellers` y su reparto. Sin él, la venta es de
quien la registró — **si esa cuenta está enlazada a una ficha de empleado**. El
`UNION ALL` con el `NOT EXISTS` es lo que evita contar la venta dos veces cuando
se dan las dos condiciones.

El fragmento está **duplicado palabra por palabra** en el motor y en el servicio
de vistas. Es deliberado: si la lista atribuyera una venta distinta de la que
paga el motor, la pantalla contradiría al pago.

## Cómo interactúan las reglas

Seis tipos, y una distinción que nadie adivina:

| Tipo | ¿Se suma o compite? |
|---|---|
| `SALE_PERCENTAGE` | Compite |
| `PRODUCT_PERCENTAGE` | Compite (gana sobre el general en sus líneas) |
| `CATEGORY_PERCENTAGE` | Compite (gana sobre el general en sus líneas) |
| `FIXED_PER_SALE` | Se suma |
| `FIXED_PER_ITEM` | Se suma |
| `TARGET_BONUS` | Se suma, una vez al mes |

`commissionsFor()` asigna **cada línea de la venta a exactamente un porcentaje**,
el más específico y con más prioridad. Con "5 % en todo" y "8 % en ferretería",
una llave paga 8 %, **no 13 %**. Las reglas fijas y los bonos sí se acumulan
encima.

Esto empezó al revés —los porcentajes se sumaban— y se arregló porque un plan de
tres reglas razonables pagaba el veinte por ciento de la venta. La pantalla lo
dice al lado de cada regla, con esas palabras, porque es la pregunta que se hace
cualquiera al armar un plan.

Un empleado **no puede tener dos planes solapados**: la comprobación de solape
existe porque la misma venta comisionaría dos veces.

## Las cuatro etapas

| Estado | Qué significa | Quién lo mueve |
|---|---|---|
| `PENDING` | El motor lo calculó. Ya está ganado, nadie lo revisó | `accrueCommissions` |
| `APPROVED` | El dueño lo autoriza. **Acá nace la deuda y acá se contabiliza** | `approveCommissions` |
| `PAID` | La plata salió, con su liquidación como documento | `payCommissionSettlement` |
| `CANCELLED` | Se descartó con motivo escrito | `cancelCommissionEntry` |

El paso de aprobación existe porque **una comisión se discute**. Sin él, una
regla mal configurada se convertiría en plata entregada antes de que nadie la
mirara.

**Se aprueba todo lo pendiente del rango, positivo y negativo.** Aprobar lo que
suma y dejar los descuentos para después sería elegir a conveniencia, y el saldo
del vendedor mentiría.

**Una liquidación no puede quedar negativa.** Si los ajustes se comen todo lo
ganado del período, lo que sobra queda pendiente para el siguiente: pagar en
negativo sería cobrarle al vendedor desde una pantalla de comisiones.

## Lo que se contabiliza

Por el mismo `PostingService` que el resto del libro, así que el cuadre, el
período abierto y los enlaces se comprueban en un solo sitio. Si la tienda no
lleva libros, se salta sin ruido.

| Momento | Asiento |
|---|---|
| Aprobar | D gasto de comisiones · C comisiones por pagar |
| Deshacer la aprobación | El contrario |
| Pagar | D comisiones por pagar · C caja o bancos |

Un devengo negativo se asienta **con los lados cambiados**, no con importes
negativos: un cargo negativo no es un cargo, es un abono.

### El fallo que tenía deshacer la aprobación

`unapprove` devolvía las comisiones a `PENDING` **sin escribir el asiento
contrario**. El gasto se quedaba en los libros con la comisión otra vez sin
aprobar, y al volver a aprobarla se contabilizaba **una segunda vez**: el mismo
devengo, dos veces en el estado de resultados y dos veces en la cuenta por
pagar.

El índice único de idempotencia no lo cubría, y no podía: el devengo **no tiene
documento de origen** —es un juicio, no una factura— así que va con
`source_id` nulo y nada lo habría frenado. Ahora `unapprove` es transaccional y
escribe el reverso.

## Pagar en efectivo saca la plata de la caja

Se registra un `WITHDRAWAL` en la sesión de caja abierta. Sin sesión abierta el
pago **se niega**, con este mensaje:

> Para pagar en efectivo hace falta una caja abierta: la plata sale de la gaveta
> y tiene que quedar registrada, o el arqueo cerraría con un faltante sin
> explicación.

## Zona horaria

Todo lo que compara con una fecha usa `(calculated_at AT TIME ZONE $tz)::date`
con la zona de la tienda. Con `::date` a secas —que es UTC— aprobar "lo de hoy"
en Managua dejaba fuera todo lo calculado después de las seis de la tarde: en una
tienda que cierra a las ocho, media jornada.

## Alcance

`StoreOwnerGuard` está también en **las lecturas**. El listado de comisiones
expone lo que gana cada persona del equipo, y eso no es asunto del mostrador.

## Lo que se dejó fuera

- **Comisión sobre el margen** en vez de sobre la venta. Requiere que el costo
  histórico sea confiable en toda la variante; con `cost_price_snapshot` en la
  línea es viable, pero cambia la conversación con el vendedor y se decide aparte.
- **Escalas por tramos** ("5 % hasta 50 000, 7 % arriba"). Se puede aproximar hoy
  con un bono por meta.
- **Comisión por cobranza** al que recupera un fiado viejo, que no es el que
  vendió.

## El interruptor de la tienda

`store_settings.commission_enabled` **manda**: con él apagado, `accrueCommissions`
se niega y contesta que la tienda no comisiona, sin mirar un solo empleado.

No siempre fue así. La columna estaba desde el diagrama original y no la leía
nadie: se devengaba igual con la tienda configurada para no comisionar. Se
encontró al construir la pantalla de configuración, cuando había que decidir si
poner el interruptor: un ajuste que no hace nada es peor que no tenerlo, porque
quien lo apaga se queda creyendo que apagó algo.

Se enciende desde **Configuración → Datos de la tienda**. El seeder de
demostración lo enciende llamando al mismo servicio que usa el dueño.
