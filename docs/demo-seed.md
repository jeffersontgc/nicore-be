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
| Los métodos de pago | **No hay servicio ni mutación que los cree.** Ver el hueco de abajo |
| El `uuid` de esos métodos | La columna no tiene generador por defecto |
| Las fechas de ventas, turnos y fichajes | Los servicios sellan con `CURRENT_TIMESTAMP`, que es lo correcto en producción y deja una demo de treinta operaciones del mismo minuto |

Nada más. Todo lo demás pasa por el servicio que le corresponde.

## Un hueco del producto que la siembra dejó a la vista

**Una tienda recién creada desde el console no puede vender.**
`PlatformStoresService.create` monta tienda, sucursal, ajustes, suscripción,
módulos y el usuario dueño — pero **no crea métodos de pago**, y
`CheckoutService` rechaza cualquier venta sin uno. No hay servicio, mutación ni
pantalla que los cree: hay que insertarlos por debajo.

La siembra los inserta y lo dice en un comentario, pero el arreglo de verdad es
uno de estos dos, y es una decisión de producto:

- sembrarlos en `create`, como se siembran los módulos y las secuencias, o
- una pantalla de configuración para administrarlos.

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
