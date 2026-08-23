# Tienda de demostración

Una ferretería de barrio con un mes de operación, sembrada **contra los
servicios de verdad**.

```bash
yarn seed:system        # el usuario de plataforma, si no existe
yarn seed:demo          # siembra lo que falte
yarn seed:demo:fresh    # borra la tienda demo y siembra de cero
yarn seed:demo:reset    # solo borra
```

Al terminar imprime con qué entrar:

```
listo — Ferretería El Yunque lista en 43.2 s
 — entrá con dueno@ferreteriaelyunque.test / Demo123456!
 — 265 ventas por C$ 317540.00 · 27 al fiado · 300 comisiones · 306 asientos
```

Los vendedores entran con su propio correo (`ana@`, `bayardo@`, `dionisio@`
`ferreteriaelyunque.test`) y la contraseña `Vende123456!`.

## La decisión que define todo: servicios, no `INSERT`

Sembrar por SQL es más corto y **produce una tienda que no existe**. Una venta no
es una fila en `sales`: es la fila, sus líneas, su movimiento de inventario, su
movimiento de caja, su cargo a la cuenta de crédito del cliente y su asiento
contable. Escribir solo la primera deja un escenario que se ve bien en una
pantalla y miente en las otras seis.

Ya había pasado dos veces mientras se construían estos módulos. Una siembra por
SQL dejó una venta al fiado **sin su cargo de crédito**, y el motor de comisiones
—que calcula lo cobrado como `abonado + (fiado − lo que sigue abierto)`— la leyó
como cobrada entera y pagó 800 córdobas en vez de 320. El fallo no estaba en el
motor.

Así que los sembradores levantan el contenedor de Nest y llaman a
`CheckoutService.createSale`, `PurchaseOrdersService.receive`,
`ExpensesWriteService.pay`, `CommissionEngineService.accrue` y los demás. Cuesta
cuarenta segundos en vez de dos, y a cambio **lo que queda en la base es lo que
habría quedado si alguien hubiera usado la aplicación**.

### Lo que sí se escribe a mano, y por qué

| Qué | Por qué |
|---|---|
| Los métodos de pago | **No hay servicio ni mutación que los cree.** Ver los hallazgos de abajo |
| El `uuid` de esos métodos | La columna no tiene generador por defecto |
| Las fechas de ventas, turnos y fichajes | Los servicios sellan con `CURRENT_TIMESTAMP`, que es lo correcto en producción y deja una demo de treinta operaciones del mismo minuto |
| `sale_sellers` en dos ventas | El punto de venta todavía no pregunta quién vendió: la atribución va por `employee_users`. Sin escribirlas, el reparto por porcentaje se queda sin un caso vivo |

Nada más. Todo lo demás pasa por el servicio que le corresponde.

### Las dos ventas a medias

Sesenta y cuarenta entre Ana y Bayardo: el que atendió y el que fue a bajar el
material. Es la venta grande de la obra, la que se hace entre dos.

Y deja a la vista, con números, la regla que nadie adivina: la V-000013 produce
**dos comisiones por vendedor** —una al 5 % general y otra al 8 % de herramienta,
cada una sobre su parte del 60/40— porque los porcentajes compiten por línea y
gana el más específico.

| Quién | Base | Comisión | Tasa |
|---|---|---|---|
| Ana (60 %) | 2 575,30 | 128,77 | 5 % |
| Ana (60 %) | 1 471,30 | 117,70 | 8 % |
| Bayardo (40 %) | 1 716,87 | 85,84 | 5 % |
| Bayardo (40 %) | 980,87 | 78,47 | 8 % |

## Cuatro huecos del producto que la siembra encontró — y se arreglaron

Sembrar contra los servicios de verdad, y después cruzar las cifras entre
módulos, encontró cuatro cosas que no eran fallos de la siembra sino del
producto. Las cuatro están corregidas.

### 1. Una tienda recién creada no podía vender

`PlatformStoresService.create` montaba tienda, sucursal, ajustes, suscripción,
módulos y dueño — pero **no creaba métodos de pago**, y `CheckoutService` rechaza
cualquier venta sin uno. No había servicio, mutación ni pantalla que los creara:
una tienda recién vendida desde el console quedaba inservible hasta que alguien
los insertaba a mano en la base.

Ahora `create` los siembra —efectivo, tarjeta y transferencia— junto con los
módulos y los ajustes, que es donde correspondía: son datos de una tienda, no del
esquema.

### 2. La existencia inicial no entraba a los libros

**El más serio.** El almacén tenía C$ 19 561 al costo y la cuenta de inventario
marcaba **−176 478**: la diferencia eran exactamente los C$ 196 039 de existencia
inicial del catálogo.

`createProduct` con `openingStock` escribía movimientos `ADJUSTMENT_IN` **sin
documento de ajuste**, y el origen `INVENTORY_ADJUSTMENT` del motor lee
`inventory_adjustments`. La entrada era invisible para la contabilidad mientras
cada venta sí abonaba inventario contra el costo. Le pasaba a cualquier tienda
que cargara su catálogo con existencia y después activara la contabilidad, que es
el orden natural.

Ahora la carga inicial **es un ajuste de inventario con su documento** `AJ-`, su
motivo y su numeración, y el motor la contabiliza como cualquier otro conteo
—cargo a inventario, abono a la cuenta de ajustes—. Se reutilizó el recorrido que
ya existía en vez de inventar un origen nuevo: la carga inicial *es* un ajuste,
el sistema dice cero y la realidad dice veinticuatro. De paso resolvió algo que
faltaba: hasta ahora no había forma de saber quién cargó esa existencia.

Con la demo sembrada, bodega y libros dan **20 786,00 los dos**.

### 3. Nadie podía devolver una venta

Cinco servicios **leían** `sale_returns` —el origen `SALE_RETURN` del motor
contable, el descuento de comisión por devolución, las vistas de comisiones y los
informes— y **ninguno la escribía**. El ajuste de comisión en contra no podía
dispararse nunca y la columna de devoluciones siempre marcaba cero.

Se implementó `createSaleReturn`, con las cuatro decisiones que el caso pedía:

- **Se devuelve una línea de la venta, no una variante.** El mismo martillo puede
  estar en dos líneas a precios distintos y con la variante no habría forma de
  saber a qué precio vuelve.
- **El importe se prorratea de la línea original.** Recalcular con el precio de
  hoy devolvería una cifra que el cliente no pagó.
- **Primero baja la deuda, después sale la plata.** Entregarle efectivo a quien
  todavía debe sería pagarle por algo que no pagó.
- **Devolver efectivo exige caja abierta** y no puede pasar del saldo de la
  gaveta. Ver el punto 4.

Devolver no es anular: `cancelSale` deshace la venta del turno en curso como si
no hubiera pasado; devolver es un hecho nuevo sobre una venta que sigue
existiendo, con su nota de crédito `NC-`. Por eso son dos mutaciones.

### 4. La devolución en efectivo podía vaciar la gaveta

Este lo encontró la prueba de la propia devolución, sobre código recién escrito:
`registerMovement` frena un retiro por encima del saldo —«no se puede sacar más
de lo que hay»— y la devolución nació **sin ese guard**, entregando 2 108
córdobas de un fondo de 1 000.

La regla se extrajo a `CashSessionsService.assertDrawerHas` y ahora la usan los
dos caminos. Es de quien es: hay dos formas de sacar efectivo de una gaveta, y
tenerla en un solo sitio es lo que evita que la segunda se olvide.

## La auditoría del flujo

```bash
yarn audit:store                            # la tienda demo
yarn audit:store "Ferretería El Martillo"   # cualquier otra
```

Comprueba **38 invariantes que cruzan módulos**: no que cada servicio responda,
sino que las cifras de uno coincidan con las del de al lado. Un módulo puede
estar perfecto por dentro y contradecir al vecino, y eso es lo que un dueño
descubre el día que cierra el mes.

Once áreas: contabilidad, inventario, caja, ventas, fiado, devoluciones,
comisiones, compras, gastos, personal, documentos y «la tienda puede operar».

Las que más valor tienen:

| Invariante | Qué caza |
|---|---|
| La bodega coincide con la cuenta de inventario | El hueco número 2 de arriba |
| El saldo de cada variante es la suma de sus movimientos | Un saldo tocado sin dejar movimiento |
| La cartera coincide con cuentas por cobrar | Fiado y libros discrepando |
| Cada devolución tiene su asiento | El hueco número 3 |
| Ningún documento se contabilizó dos veces | Un barrido perdiendo la idempotencia |
| Ningún asiento quedó con número provisional | Un `TMP-` que no se resolvió |
| A quien salió se le desactivó la membresía | Un despedido que sigue pudiendo vender |

Una de ellas acusó al código de un fallo que no tenía: miraba `users.status`
cuando lo que bloquea la entrada es `users_tenants.status`. Y tiene que ser así
—quien trabaja en dos tiendas y sale de una no puede quedar fuera de la otra— así
que la equivocada era la comprobación, no el código.

## Qué siembra, y por qué así

### La tienda

Ferretería de barrio en Managua, tipo de negocio `HARDWARE`, plan `FULL`, IVA
activo al 15 % **inclusivo** (el precio del estante es lo que paga el cliente),
fiado habilitado, una sucursal y **dos cajas registradoras**.

Dos cajas y no una: con una sola, dos vendedores no pueden tener turno abierto a
la vez y todas las ventas saldrían de la misma persona.

**Se le encienden todos los módulos**, no solo el stack de ferretería. El stack
de `HARDWARE` no incluye personal, comisiones, gastos, contabilidad ni entregas
—son módulos que se ofrecen aparte— y la demo existe para recorrer el sistema
entero. Es una decisión de la demo, no un descuido del stack.

### El personal, con sus huecos a propósito

Una tienda de demostración sin problemas no enseña nada: las pantallas de
personal y comisiones existen justamente para señalar lo que falta.

| Quién | Qué enseña |
|---|---|
| **Ana Rugama** | Completa: contrato indefinido, sueldo, viático, horario, plan de comisión. Es quien más vende |
| **Bayardo Solís** | Contrato **que vence en doce días**: el aviso de renovación |
| **Carla Mendoza** | **Sin contrato registrado** y sin cuenta en el sistema: trabaja en bodega. Es el aviso de "trabaja sin papel" |
| **Dionisio Pavón** | **Ya no trabaja.** Se le terminó después de vender, así que su expediente conserva sus ventas y sus comisiones |

**Quien vende necesita cuenta propia**, y no es un adorno: la comisión se
atribuye por `employee_users` —qué ficha de empleado corresponde al usuario que
registró la venta— porque el punto de venta todavía no pregunta "¿quién vendió?".
Con las 265 ventas registradas por el dueño, las 265 comisiones serían del dueño.

Los que venden se crean con `UsersService.createSeller`, que monta en una
transacción el usuario, su membresía, su acceso a la tienda, su ficha y el enlace
entre las dos. Carla va por `saveEmployee`: no todo el que trabaja acá necesita
entrar al sistema.

### El mes de mostrador

265 ventas en 78 turnos de caja, de lunes a sábado —**domingo cerrado**, porque
un mes sin un solo día en blanco se nota falso en la serie del informe—.

Cada vendedor abre su turno en su caja, cobra con su cuenta y cierra con arqueo.
Una de cada siete veces sobra o falta algo en la gaveta: un mes de arqueos
exactos deja la pantalla de diferencias sin nada que decir.

La mezcla: siete de cada diez de contado en efectivo, dos con tarjeta —**que no
entra a la gaveta**, y ahí está la mitad del sentido del arqueo— y una al fiado.

**La siembra lleva la cuenta de las existencias.** Sin eso, un mes de carritos al
azar agota el anticorrosivo —que abre con ocho galones— y el servicio rechaza la
venta con toda la razón: no se puede vender lo que no está.

### El fiado

27 ventas al crédito. Dos de cada tres se abonan, la tercera **queda abierta**:
es la cartera que la pantalla de cobranza tiene que enseñar, con su antigüedad.
De las que se abonan, la mitad va a medias — y esa es la que hace interesante la
comisión al cobrar, porque comisiona el cuarenta por ciento.

**Los abonos se cobran dentro del turno del día que les toca**, no al final. Un
abono en efectivo exige una caja abierta —la plata entra a la gaveta y tiene que
quedar registrada— así que se programan para un día posterior a la venta y se
cobran cuando ese día llega. Es además lo que pasa en el mostrador.

### Las comisiones

Plan **Mostrador**: 5 % en todo, **8 % en herramienta manual**, y un bono de 500
si cobra 40 000 en el mes.

Es el plan que enseña la regla que nadie adivina: con las dos primeras activas,
un martillo paga **8 %, no 13 %** —los porcentajes compiten por la misma línea y
gana el más específico— mientras que el bono **sí se suma**.

El barrido corre **después de los abonos del fiado**. Si corriera antes, la mitad
de las comisiones saldría en cero y habría que volver a calcular para verlas.

A Ana se le autoriza, liquida y paga; Bayardo se queda con lo devengado sin
autorizar. Con todo pagado, el recorrido de autorizar → liquidar → pagar no se ve.

### Lo demás

| Módulo | Qué queda sembrado |
|---|---|
| Catálogo | 6 categorías, 5 marcas, 5 unidades, 34 artículos con código de barras y existencia inicial |
| Compras | Tres recorridos: una pagada, una **por pagar** y un pedido **en camino** |
| Gastos | Siete: cuatro pagados, dos aprobados sin pagar y uno **esperando aprobación** |
| Entregas | Tres: una entregada y cobrada contra entrega, una en camino y una **programada para mañana** |
| Asistencia | 49 jornadas con llegadas tarde, ausencias y horas extra, y **un turno sin cerrar** de anteayer |
| Permisos | Tres: uno autorizado, uno rechazado con motivo y uno **esperando respuesta la semana que viene** |
| Tipo de cambio | 22 tasas, la oficial y la del negocio, para que la brecha y el gráfico tengan serie |
| Contabilidad | Activada y barrida: 306 asientos, cargos y abonos cuadrados |

## Se puede volver a correr

Cada paso comprueba si lo suyo ya está y se salta. La segunda corrida tarda tres
segundos y no duplica nada:

```
tienda — Ferretería El Yunque ya existe, se reutiliza
catálogo — 34 artículos ya estaban
ventas — 265 ya estaban, se salta
comisiones — 0 devengadas por C$ 0.00 sobre lo cobrado
contabilidad — 0 asientos en total
```

El barrido contable y el devengo de comisiones **no necesitan un centinela**: son
idempotentes por construcción —el contable por un índice único parcial, el de
comisiones porque calcula la diferencia con lo ya devengado— así que volver a
llamarlos no escribe nada.

La siembra es **reproducible**: el generador va con semilla fija, así que dos
corridas de la misma versión producen la misma tienda. Sin eso, "el informe da
317 540" deja de poder comprobarse.

## Lo que cinco fallos de la siembra enseñaron del sistema

Sembrar contra los servicios de verdad significa chocar con sus guards. Los cinco
choques fueron correctos, y vale anotarlos:

1. **Pagar en efectivo exige una caja abierta.** Vale para pagar a un proveedor,
   pagar un gasto, recibir un abono y pagar una comisión. La plata que entra o
   sale de la gaveta tiene que quedar registrada o el arqueo cierra con un
   faltante que nadie puede explicar. La siembra paga por transferencia lo que
   ocurre fuera del turno.
2. **No se puede vender lo que no hay.** La siembra lleva la cuenta.
3. **La tasa de impuesto va en fracción**: el 15 % es `0.15`. Con `15` la venta
   salía con el subtotal dividido entre dieciséis. El DTO lo valida con
   `@Max(1)`, pero **llamar al servicio directamente no dispara
   class-validator** —eso corre en la capa de GraphQL— así que la siembra tiene
   que respetar el contrato a mano.
4. **El repartidor es un usuario, no un empleado.** Confundirlos da "no trabaja
   en esta tienda" sobre alguien que sí trabaja.
5. **Un permiso de un tipo que no requiere autorización nace autorizado.**
   Intentar aprobarlo otra vez lo rechaza el servicio, con razón.

Y una del propio devengo: **el rango de aprobación de comisiones va sobre
`calculated_at`, no sobre la fecha de la venta.** Aprobar "la primera quincena"
después de barrer hoy no encuentra nada, aunque las ventas sean de hace tres
semanas.

## Lo que sí cuadra

Cruzado sobre la tienda sembrada:

| Comprobación | Resultado |
|---|---|
| Partida doble | Descuadre **0,00** sobre 306 asientos y 1 407 líneas |
| Activo = pasivo + resultado | 105 861,50 = 54 849,27 + 51 012,23 |
| Existencias negativas | Ninguna |
| Turnos de caja | 78, todos cerrados con su arqueo |
| Comisión sobre la base | 4,33 % — coherente con la mezcla de 5 % y 8 % menos lo no cobrado |
| Ventas de contado con comisión | 238 de 238 |
| Ventas fiadas sin comisión | 22 de 27 — **correcto**: se gana al cobrar, y el abono va a la cuenta del cliente con atribución FIFO |
| Expediente de quien salió | Dionisio conserva sus 109 comisiones y sus ventas |

## El reinicio

`seed:demo:reset` borra la tienda entera, de hijo a madre, y después los usuarios
del dominio `@ferreteriaelyunque.test` — `.test` está reservado y nunca va a ser
un dominio real.

**La lista de tablas salió del esquema, no de la memoria.** La primera versión se
escribió a ojo y falló seis veces seguidas: `accounting_accounts` se llama
`accounts`, `expense_lines` se llama `expense_items`, `product_barcodes` no lleva
`variant` en el nombre, y faltaban `sale_items`, los historiales de precio y
costo, y las promociones. Adivinar nombres de tabla no es una técnica.

Dos órdenes que no son negociables:

- **Las ventas, las compras y los gastos apuntan a su asiento**, así que primero
  se sueltan esos punteros y el libro se borra después.
- **El plan de cuentas va al final**, después de los gastos y de los bancos: las
  categorías de gasto y las cuentas financieras apuntan a una cuenta contable.

## Estructura

```
src/database/seeds/
├── system-user.seed.ts     ← el usuario de plataforma (ya existía)
└── demo/
    ├── data.ts             ← la tienda escrita como datos: quién, qué, cuánto
    ├── context.ts          ← el contenedor de Nest, el alcance y las fechas
    ├── store.seed.ts       ← tienda, sucursal, plan, módulos, pagos, cajas
    ├── partners.seed.ts    ← clientes, proveedores y tipo de cambio
    ├── catalog.seed.ts     ← categorías, marcas, unidades, IVA y artículos
    ├── staff.seed.ts       ← áreas, cargos, personas, contratos, horarios
    ├── purchases.seed.ts   ← pedido, entrada, factura y pago
    ├── sales.seed.ts       ← el mes de turnos, ventas y abonos
    ├── operations.seed.ts  ← gastos, entregas, asistencia y permisos
    ├── commissions.seed.ts ← plan, reglas, devengo y liquidación
    ├── accounting.seed.ts  ← activar y barrer
    ├── reset.seed.ts       ← el borrado, en orden
    ├── run.ts              ← el orquestador
    └── reset.ts            ← solo borrar
```

El orden del orquestador **es causal, no alfabético**: el personal antes de las
ventas porque quien vende necesita cuenta; las comisiones después de los abonos
porque se ganan al cobrar; la contabilidad al final porque barre lo que la tienda
ya registró.

## Las dos auditorías

```bash
yarn audit:store   # los invariantes de lo que ya está guardado
yarn audit:pos     # ejecuta el flujo del mostrador y mide el efecto
```

Hacen falta las dos y no se solapan. `audit:store` no toca nada: mira si los
saldos, las cuentas y los libros cuadran entre sí. `audit:pos` **hace** una
venta al contado, una fiada, un abono y una devolución contra la API real —con
el servidor levantado— y comprueba que la existencia baje, que la caja reciba
lo que le toca y que la comisión se devengue al cobrar y se descuente al
devolver. Una encuentra el dato torcido; la otra, el flujo torcido.

`audit:pos` deja ventas nuevas sin asentar, porque la contabilidad asienta por
lotes a demanda. No es un fallo: se corre `postAccountingEntries` del período y
`audit:store` vuelve a 37/37.

### Dos cosas que salieron al auditar con billetes de verdad

**`paid_total` es lo cobrado, no lo entregado.** El sembrador nunca paga de
más, así que hasta que una auditoría pagó con el doble no se vio que dos
invariantes de `audit:store` daban por hecho que `paid_total` era lo que el
cliente puso sobre el mostrador. Lo entregado vive en `sale_payments`; la
diferencia es el vuelto. Los invariantes quedaron como
`sum(cobros) = paid_total + change_total` y `paid_total + credit = total`.

No se podía arreglar al revés —guardando lo entregado en `paid_total`— porque
el motor de comisiones lo lee como lo cobrado y habría comisionado el vuelto.

**La comisión va sobre el subtotal.** Sin el impuesto, que no es del negocio.
Y el registro es **incremental**: cada asiento guarda la diferencia con lo ya
devengado, así que `commission_amount` no es `base × tasa` fila a fila. Solo
cuadra el acumulado por venta.
