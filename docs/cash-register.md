# 💵 Caja

Control del efectivo del punto de venta: apertura con fondo, movimientos del turno y arqueo al cierre.

## 1. Una sesión es un turno

`cash_register_sessions` representa **un turno de un cajero en una caja**, no un día. Se abre contando el fondo inicial y se cierra contando lo que hay. Si la pulpería tiene dos turnos, el día tiene dos sesiones.

Cada sesión guarda su fondo inicial, lo esperado, lo contado, la diferencia y quién la abrió y cerró. Así, si falta dinero, se sabe en el turno de quién faltó.

## 2. Qué entra en la caja y qué no

| Operación | Caja física | Movimiento |
|---|---|---|
| Venta en efectivo | entra | `SALE` |
| Venta con tarjeta o transferencia | **no la toca** | ninguno |
| **Venta fiada** | **no entra nada** | **ninguno** |
| **Abono a un fiado** | **entra** | `CREDIT_PAYMENT` |
| Devolución en efectivo | sale | `REFUND` |
| Retiro del dueño | sale | `WITHDRAWAL` |
| Ingreso de cambio | entra | `DEPOSIT` |
| Corrección de conteo | ajusta | `ADJUSTMENT` |

**Las dos filas en negrita son las que descuadran la caja si se tratan mal.** La venta fiada es una venta pero no entra dinero; el abono entra dinero pero no es una venta de hoy. Un arqueo que sume "todas las ventas del turno" y nada más falla en ambos casos.

Las ventas con tarjeta o transferencia tampoco tocan la gaveta: se registran en la venta y se concilian con el banco aparte. El cierre **muestra** el desglose por método aunque solo cuente el efectivo, porque el cajero necesita ver "vendí C$ 10.000: 6.000 en efectivo, 3.000 con tarjeta, 1.000 fiado".

## 3. El cálculo del cierre

```
esperado = fondo inicial
         + ventas en efectivo
         + abonos a fiado
         + depósitos
         − devoluciones en efectivo
         − retiros

diferencia = contado − esperado
```

Un negativo es faltante y un positivo, sobrante. Ambos se guardan; ninguno impide cerrar.

## 4. Turno y día: los flujos se suman, los saldos no

Cuando el dueño pregunta cómo fue el día, hay que sumar las sesiones de esa jornada — pero no todo se suma igual.

**Se suma:** ventas, abonos, depósitos, retiros, devoluciones y **las diferencias** (si un turno cerró en 0 y otro en −50, el día cerró en −50).

**No se suma el fondo inicial.** Si Juan abrió con C$ 500 y María abrió con C$ 500, **son los mismos billetes**: los que Juan dejó en la gaveta. Sumarlos inventa C$ 1.000 que nunca existieron.

**No se suma el efectivo final.** Al cierre del día hay lo que contó el último turno, no la suma de todos los conteos.

Es el error clásico del reporte diario. Todo esto sale de las sesiones existentes agrupadas por sucursal y fecha: **no hace falta tabla nueva**.

**Convención de día comercial:** una sesión que abre a las 6pm y cierra a la 1am cuenta como del día en que **abrió**. Así la jornada no se parte en dos.

## 5. Configuración

```
cash_session_per_user    true  → cada cajero abre y cierra la suya (por defecto)
                         false → caja compartida, se cierra una vez
```

En `store_settings`, con override nullable en `branch_settings` — igual que el fiado, porque la sucursal grande puede querer turnos y la pequeña no.

No son dos modelos distintos: con `false` simplemente hay una sesión que dura todo el día. Lo que cambia es si un cajero puede vender en la sesión que abrió otro.

**Lo que se pierde con `false`** no es la trazabilidad —`cash_movements.created_by` sigue registrando quién hizo cada movimiento, así que se ve qué vendió cada persona— sino el **conteo físico por persona**: nadie cuenta el dinero al cambiar de turno, y el faltante aparece al final sin dueño.

El valor por defecto es `true` para que quien tiene varios cajeros arranque protegido sin saber que la opción existe. Un negocio de una sola persona no nota la diferencia: abre en la mañana, cierra en la noche, una sesión.

## 6. Reglas acordadas

**El arqueo cuenta solo efectivo.** Tarjetas y transferencias se concilian con el banco; el cierre las muestra pero no las cuenta.

**No se puede vender sin caja abierta.** Esas ventas quedarían fuera de todo arqueo y de todo corte.

**Se puede cerrar con diferencia, pero exige nota.** Bloquear el cierre deja al cajero atrapado a las diez de la noche; no registrar nada vuelve invisibles los faltantes.

**Cierra quien abrió, o el dueño.** Que un cajero cierre la caja de otro es la vía directa a discusiones sobre faltantes.

**Los retiros son del dueño.** Es dinero saliendo sin contrapartida; un vendedor no debería poder.

**La sesión que quedó abierta de ayer se avisa, no se cierra sola.** Cerrarla automáticamente pierde el conteo real y deja el faltante sin dueño.

## 7. Cambios en el modelo

Lo que ya existía: `cash_registers`, `cash_register_sessions` con fondo/esperado/contado/diferencia, y `cash_movements` con sus siete tipos y el enlace a pagos de venta y de devolución.

Lo que se añade:

| Cambio | Por qué |
|---|---|
| `cash_movements.credit_transaction_id` | El abono entra a caja pero no es venta ni devolución: sin esto, el dinero entra sin saberse de qué deuda venía |
| `CREDIT_PAYMENT` en `cash_movement_type` | Para no confundir cobranza con `DEPOSIT`, que es traer cambio |
| Índice único parcial: una sesión `OPEN` por caja | Dos sesiones simultáneas en la misma caja hacen que ningún arqueo cuadre |
| `cash_session_per_user` en `store_settings` y `branch_settings` | La configuración de la sección 5 |
| `created_at` / `updated_at` en `cash_registers` | La tabla no tenía timestamps |

## 8. Implementado

`CashSessionsService` (`src/cash-registers/services/cash-sessions.service.ts`) y su resolver. Siete operaciones: `myCashSession`, `cashSessionSummary`, `cashMovements`, `cashSessions`, `openCashSession`, `registerCashMovement` y `closeCashSession`.

El alta de cajas vive aparte, en `CashRegistersService`: `createCashRegister` y `updateCashRegister`, ambas con `StoreOwnerGuard`. Una caja se **desactiva**, nunca se borra —tendría que llevarse sus turnos por delante— y no se puede desactivar con un turno abierto, que quedaría sin sitio donde cerrarse. Tampoco se puede mover de sucursal: sus arqueos ya están contados donde ocurrieron.

Cinco cosas de la implementación que conviene tener escritas:

**El esperado se calcula desde `cash_movements`, no desde las ventas.** La gaveta es un libro de entradas y salidas, y hay entradas que no son venta —abonos, ingresos de cambio— y ventas que no son entrada —la fiada, la tarjeta—. Sumar ventas daría otro número, y sería el equivocado. La apertura también deja su movimiento (`OPENING`), así que la gaveta se explica leyendo una sola tabla de principio a fin.

Convención de signo: `OPENING`, `SALE`, `CREDIT_PAYMENT` y `DEPOSIT` entran positivos; `REFUND` y `WITHDRAWAL` se guardan positivos y se restan; `ADJUSTMENT` se guarda con su signo. `CLOSING` no cuenta —es el asiento de la diferencia, no dinero que se movió—.

**El desglose por método pidió una columna nueva.** El efectivo se podía reconstruir por `cash_movements.sale_payment_id`, pero la tarjeta y la transferencia no dejan movimiento de caja, y por rango de horas la cuenta se mezcla con la de otra caja de la misma sucursal. Se agregó `sales.cash_session_id` en la migración `1756100000000-PosWritePath`.

**El esperado nunca viaja en la petición de cierre.** Solo el conteo. Aceptarlo del cliente sería dejar que la pantalla decida si la caja cuadró.

**El `id` del usuario validado viaja como texto.** `users.id` es `bigint` y TypeORM lo entrega como cadena, así que comparar `opened_by` contra `user.id` con `===` da siempre falso. Con `cash_session_per_user` encendido —el valor por defecto— eso hacía que `myCashSession` no encontrara nunca el turno propio: el cajero veía "la caja está cerrada" con su turno abierto delante, y `close` le negaba cerrar el suyo salvo que fuera dueño. Los dos lados se convierten con `Number()`.

**Lo que devuelven las mutaciones se relee con sus relaciones.** `save` de TypeORM trae solo las columnas, y `CashRegisterSession.cashRegister` y `CashRegister.storeBranch` no son nulables en el esquema de GraphQL. Sin releer, la operación se ejecuta de verdad pero la respuesta falla con *Cannot return null for non-nullable field*, y quien está en el mostrador ve un error sobre algo que sí ocurrió.

Lo que sigue fuera: el aviso de la sesión que quedó abierta de ayer —el modelo lo permite, falta el proceso que la detecte— y el corte del día sumando las sesiones de la jornada, que es un reporte y vive en `dashboards`.

## El número de la operación

Cada forma de cobro puede exigir el número de la operación
(`payment_methods.requires_reference`). Con el interruptor encendido, el punto de
venta **no deja cerrar la venta sin él**: es lo que permite encontrar después el
depósito en el estado del banco.

La columna llevaba tiempo en la tabla sin que nadie la leyera. Se conectó en
`CheckoutService.resolvePayments` al construir la pantalla de catálogos, cuando
hubo que decidir si ponía el interruptor: un ajuste que no hace nada es peor que
no tenerlo. Se enciende en **Configuración → Catálogos → Formas de cobro**.

El efectivo lo trae apagado, y así debe quedarse: pedir un número de operación
para un billete es fricción sin nada a cambio.
