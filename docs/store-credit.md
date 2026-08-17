# 🧾 Fiado

Venta a crédito informal: el negocio entrega la mercadería y el cliente paga después, en abonos o de una vez. Es la práctica habitual en pulperías, distribuidoras y tiendas de barrio, y suele llevarse en un cuaderno.

> **Estado: el cargo desde la venta, implementado.** `CustomerCreditService`
> (`src/customers/services/customer-credit.service.ts`) abre la cuenta si es el
> primer fiado, la bloquea con `FOR UPDATE`, carga el `CHARGE` y actualiza el
> saldo — todo dentro de la transacción de la venta. Anular la venta escribe un
> `REVERSAL`, no borra el cargo: el estado de cuenta tiene que enseñar que se
> fió y que se quitó, no un hueco.
>
> **Falta el abono.** Registrar un `PAYMENT` con su entrada a caja, la lista de
> deudores y el estado de cuenta siguen por escribir. El reporte de fiado ya los
> lee (`storeCreditReport`).

## 1. El principio: el deudor es un cliente

No hay entidad "deudor". Un deudor es **un cliente con cuenta de crédito abierta**, y "mis deudores" es la lista de clientes con saldo pendiente.

El motivo es práctico: cuando le fías a alguien, esa venta queda a su nombre (`sales.customer_id`). Si los deudores vivieran en una tabla aparte, la venta fiada no sabría a quién apuntar, y el historial de compras y el de deuda quedarían separados.

Lo que sí hace falta es un **alta rápida**: nombre, teléfono y cédula. En una pulpería nadie va a rellenar una ficha de cliente completa para fiar C$ 200.

## 2. La cuenta es de la tienda; el movimiento, de la sucursal

Esta es la decisión que da el control que se busca.

**El caso:** María fía en la sucursal 1 de Vozmen y luego intenta fiar en la sucursal 2.

```
María González · cédula 001-120589-0001N
Límite    C$ 1.000     Debe  C$ 800     Disponible  C$ 200
Último movimiento: fiado de C$ 800 el 10/08 · Sucursal Centro
```

Como la cuenta es de la tienda, su límite es **uno solo** para los tres locales: en la sucursal 2 solo le quedan C$ 200 de margen. Y como cada movimiento guarda su sucursal, la sucursal 1 sigue viendo lo suyo y el dueño ve el total.

Con una cuenta por sucursal, María tendría C$ 1.000 en cada una y podría deber C$ 3.000 sin saltarse ninguna regla.

Consecuencia buscada: **puede abonar en cualquier sucursal**, no solo donde fió.

## 3. Modelo de datos

### Lo que ya existe

| Tabla / columna | Para qué |
|---|---|
| `store_settings.allow_credit_sales` | El interruptor de fiado de la tienda |
| `branch_settings.allow_credit_sales` | Nullable: una sucursal puede sobrescribir la política |
| `customers.identity_document` | La cédula, que en fiado es la garantía |
| `customers.credit_enabled` | Si a ese cliente concreto se le fía |
| `customer_credit_accounts` | Límite, saldo actual y estado, por `(tienda, cliente)` |
| `customer_credit_transactions` | `CHARGE`, `PAYMENT`, `ADJUSTMENT`, `REFUND`, `REVERSAL`, con el saldo resultante |
| `sale_status.CREDIT` · `payment_method_type.CREDIT` | Marcan la venta fiada |
| `attachments` | Polimórfico: la foto del deudor y la de su cédula |

### Lo que hay que añadir

**`customer_credit_transactions.store_branch_id`** — dónde ocurrió el movimiento. Es la pieza que permite que una sucursal consulte lo que se fió en otra.

**`customer_credit_transactions.due_date`** (nullable) — cuándo se espera el pago. Sin esto hay deudores pero no morosos.

**`store_settings.default_credit_limit`** — límite que se propone al abrir una cuenta nueva, para agilizar el alta. El dueño lo cambia por cliente cuando quiera.

Nada más. El resto del fiado ya estaba modelado.

## 4. Configuración

Dos niveles, con el mecanismo que ya existe:

```
store_settings.allow_credit_sales     política de la tienda
  └── branch_settings.allow_credit_sales   NULL = hereda · true/false = sobrescribe
```

Una sucursal en zona complicada puede tener el fiado apagado aunque la tienda lo permita.

Por cliente, `customers.credit_enabled` decide si a esa persona se le fía, y `customer_credit_accounts.credit_limit` cuánto. **El límite lo pone el dueño**, partiendo del valor por defecto de la tienda.

## 5. Las cinco reglas acordadas

**Al llegar al límite se advierte, no se bloquea.** El cajero ve el aviso y solo el dueño puede autorizar pasarse. Bloquear en seco hace que el cajero acabe anotando en un cuaderno aparte, y ahí se pierde el sistema entero.

**El vendedor puede fiar dentro del límite.** Pasarse de él, solo el dueño.

**La venta fiada no entra en caja.** Es lo que más fácil se escapa: si el arqueo cuenta la venta fiada como efectivo, la caja no cuadra al cierre. Y al revés — cuando María abona, **sí** entra efectivo que no corresponde a ninguna venta de ese día. Ambos movimientos tienen que quedar separados en `cash_movements`.

**La fecha de pago es opcional.** En la pulpería es "cuando cobre la quincena"; forzarla estorbaría. Pero sin ella no hay lista de morosos.

**No se cobran intereses ni mora.** En el fiado de barrio no se estila, y meterlo complicaría el cálculo para nada.

## 6. Flujos

**Alta del deudor** — el dueño registra al cliente con nombre, teléfono y cédula, le adjunta la foto si quiere, y le abre cuenta con su límite.

**Fiar** — la venta se marca como crédito y genera un `CHARGE` en la cuenta, con la sucursal y la fecha esperada de pago. El saldo sube.

**Abonar** — se registra un `PAYMENT` en cualquier sucursal. El saldo baja y entra efectivo a la caja de esa sucursal.

**Consultar antes de fiar** — se busca al cliente por cédula o nombre y se ve su saldo, su disponible y en qué sucursales debe. Esta es la consulta que evita el caso de María.

**Cobrar** — la lista de deudores con saldo, ordenable por antigüedad, y la de morosos cuando la fecha esperada ya pasó.

## 7. Dependencia con ventas

El `CHARGE` lo genera la venta al fiado, y **las mutaciones de venta todavía no existen**. Se puede construir todo lo demás —cuentas, límites, abonos, consultas, estado de cuenta— y dejar el enganche con la venta para cuando llegue el módulo de ventas. Registrar abonos y consultar saldos funciona desde el primer día.

## 8. Lo que queda fuera

- Intereses, mora y refinanciamiento.
- Recordatorios automáticos por WhatsApp o SMS — el modelo de notificaciones existe, pero es otra fase.
- Firma digital del deudor.
- Fiado entre tiendas distintas: la cuenta es de una tienda, no de la plataforma.
