import { CashRegister } from '../../../cash-registers/entities/cash-register.entity';
import { CashSessionsService } from '../../../cash-registers/services/cash-sessions.service';
import { CreditPaymentsService } from '../../../customers/services/credit-payments.service';
import { PaymentMethod } from '../../../sales/entities/payment-method.entity';
import { Sale } from '../../../sales/entities/sale.entity';
import { CheckoutService } from '../../../sales/services/checkout.service';
import { CatalogIndex } from './catalog.seed';
import { PartnerIndex } from './partners.seed';
import { StaffIndex, StaffMember } from './staff.seed';
import { PRODUCTS } from './data';
import {
  DemoContext,
  daysAgo,
  instantAt,
  makeRandom,
  money,
  pickInt,
  pickOne,
} from './context';

/**
 * Un mes de mostrador.
 *
 * ## Por qué cada venta la registra su vendedor
 *
 * La comisión se atribuye por `employee_users`: qué ficha de empleado
 * corresponde al usuario que registró la venta. El punto de venta todavía no
 * pregunta "¿quién vendió?", así que **si todas las ventas las registrara el
 * dueño, las comisiones serían todas del dueño** y el módulo no tendría nada que
 * enseñar. Cada vendedor abre su turno en su caja y cobra con su cuenta, que es
 * además como funciona en una ferretería con dos cajas.
 *
 * ## Por qué hay que reescribir las fechas
 *
 * `CheckoutService` sella la venta con `CURRENT_TIMESTAMP`, que es lo correcto
 * en producción y deja una demo con treinta ventas del mismo minuto. Después de
 * crear cada venta se mueve su instante al día que le toca —y con él sus pagos,
 * su movimiento de caja, su cargo al fiado y su movimiento de inventario—.
 * **Las seis tablas juntas o ninguna:** mover solo `sales.completed_at` deja el
 * libro de inventario y el arqueo de caja en el día de hoy, y entonces el
 * informe del mes y el arqueo del turno se contradicen.
 *
 * ## La mezcla
 *
 * Ni todo de contado ni todo fiado. Aproximadamente: siete de cada diez de
 * contado en efectivo, dos con tarjeta o mixtas, y una fiada a quien tiene
 * crédito. De lo fiado, una parte se abona después y otra queda abierta y
 * vencida — que es lo que le da algo que decir a la pantalla de cobranza.
 */

/** Los turnos de caja, para poder cerrarlos y refechar el arqueo. */
interface Shift {
  sessionUuid: string;
  seller: StaffMember;
  date: string;
}

export interface SalesOutcome {
  sales: number;
  credit: number;
  collected: number;
  shifts: number;
}

/**
 * Mueve una venta y todo lo que cuelga de ella al instante que le toca.
 *
 * Va por SQL porque **es exactamente lo que no debe existir en producción**: los
 * servicios no exponen "cambiá la fecha de esta venta" y no deberían. Es una
 * licencia de la siembra, y por eso está en un solo sitio y nombrada.
 */
const retimeSale = async (
  ctx: DemoContext,
  saleUuid: string,
  instant: string,
): Promise<void> => {
  await ctx.dataSource.query(
    `
    WITH v AS (
      SELECT id FROM sales WHERE uuid = $1::uuid AND store_id = $2
    ),
    s AS (
      UPDATE sales SET completed_at = $3::timestamptz,
                       created_at   = $3::timestamptz,
                       updated_at   = $3::timestamptz
       WHERE id IN (SELECT id FROM v) RETURNING id
    ),
    p AS (
      UPDATE sale_payments SET paid_at = $3::timestamptz,
                               created_at = $3::timestamptz
       WHERE sale_id IN (SELECT id FROM v) RETURNING id
    ),
    m AS (
      UPDATE cash_movements SET created_at = $3::timestamptz
       WHERE sale_payment_id IN (
         SELECT id FROM sale_payments WHERE sale_id IN (SELECT id FROM v)
       ) RETURNING id
    ),
    c AS (
      UPDATE customer_credit_transactions SET created_at = $3::timestamptz
       WHERE sale_id IN (SELECT id FROM v) RETURNING id
    )
    UPDATE inventory_movements SET created_at = $3::timestamptz
     WHERE sale_item_id IN (
       SELECT id FROM sale_items WHERE sale_id IN (SELECT id FROM v)
     )
    `,
    [saleUuid, ctx.storeId, instant],
  );
};

/** Lo mismo para el turno: la apertura y el cierre del día que le toca. */
const retimeShift = async (
  ctx: DemoContext,
  sessionUuid: string,
  openedAt: string,
  closedAt: string,
): Promise<void> => {
  await ctx.dataSource.query(
    `UPDATE cash_register_sessions
        SET opened_at = $2::timestamptz,
            closed_at = CASE WHEN closed_at IS NULL THEN NULL
                             ELSE $3::timestamptz END
      WHERE uuid = $1::uuid`,
    [sessionUuid, openedAt, closedAt],
  );
};

/** Los códigos del catálogo, para sortear sin castear la tabla de datos. */
const SKUS: string[] = PRODUCTS.map((item) => item.sku);
const PRICE = new Map<string, number>(
  PRODUCTS.map((item) => [item.sku, item.price]),
);

interface Cart {
  items: Array<{ variantUuid: string; quantity: number }>;
  /** Lo que va a costar, calculado igual que lo calcula el servidor. */
  total: number;
}

/**
 * Un carrito creíble, con su total, **que no vende lo que no hay**.
 *
 * `stock` es la existencia que va quedando: se carga del inventario real después
 * de las compras y se descuenta a medida que la siembra vende. Sin esto, un mes
 * de carritos al azar agota el anticorrosivo —que abre con ocho galones— y el
 * servicio rechaza la venta con toda la razón: no se puede vender lo que no está.
 *
 * **El total se calcula acá y no se le pregunta al servidor**, porque
 * `createSale` exige que lo pagado más lo fiado cuadre con el total —y con razón:
 * fiar es una decisión, no el resto de una resta—.
 *
 * Se puede calcular sin duplicar las reglas de precio porque **el impuesto es
 * inclusivo**: los 320 córdobas del martillo son lo que paga el cliente, así que
 * el total es la suma de precio por cantidad. Con impuesto añadido habría que
 * replicar el prorrateo del servidor, y eso sí sería duplicar lógica.
 */
const buildCart = (
  random: () => number,
  catalog: CatalogIndex,
  stock: Map<string, number>,
): Cart => {
  // Solo lo que tenga algo en existencia. Se deja un margen de una unidad para
  // que la tienda no quede en cero absoluto en todo: un catálogo entero agotado
  // tampoco se parece a una ferretería.
  const available = SKUS.filter((sku) => (stock.get(sku) ?? 0) > 1);
  if (available.length === 0) return { items: [], total: 0 };

  const lines = Math.min(pickInt(random, 1, 4), available.length);
  const chosen = new Set<string>();
  let guard = 0;
  while (chosen.size < lines && guard < 40) {
    chosen.add(pickOne(random, available));
    guard += 1;
  }

  const items: Array<{ sku: string; variantUuid: string; quantity: number }> =
    [];

  for (const sku of chosen) {
    const left = stock.get(sku) ?? 0;
    const price = PRICE.get(sku) ?? 0;
    // El cable, los tornillos y los bloques se venden por metro, libra y ciento:
    // cantidades grandes. El juego de llaves, de una en una.
    const wanted = price < 60 ? pickInt(random, 3, 25) : pickInt(random, 1, 3);
    const quantity = Math.min(wanted, left - 1);
    if (quantity <= 0) continue;

    items.push({
      sku,
      variantUuid: catalog.variantBySku.get(sku) ?? '',
      quantity,
    });
    stock.set(sku, left - quantity);
  }

  return {
    items: items.map(({ variantUuid, quantity }) => ({
      variantUuid,
      quantity,
    })),
    total: money(
      items.reduce(
        (sum, item) => sum + (PRICE.get(item.sku) ?? 0) * item.quantity,
        0,
      ),
    ),
  };
};

export const seedSales = async (
  ctx: DemoContext,
  catalog: CatalogIndex,
  partners: PartnerIndex,
  staff: StaffIndex,
): Promise<SalesOutcome> => {
  const checkout = ctx.get(CheckoutService);
  const sessions = ctx.get(CashSessionsService);
  const credit = ctx.get(CreditPaymentsService);

  const already = await ctx.dataSource
    .getRepository(Sale)
    .count({ where: { storeId: ctx.storeId } });
  if (already > 0) {
    ctx.log('ventas', `${already} ya estaban, se salta`);
    return { sales: already, credit: 0, collected: 0, shifts: 0 };
  }

  const registers = await ctx.dataSource.getRepository(CashRegister).find({
    where: { storeBranchId: ctx.branchId },
    order: { id: 'ASC' },
  });
  if (registers.length === 0) {
    throw new Error('La tienda no tiene cajas registradoras.');
  }

  const methods = await ctx.dataSource
    .getRepository(PaymentMethod)
    .find({ where: { storeId: ctx.storeId } });
  const cash = methods.find((row) => row.code === 'EFECTIVO');
  const card = methods.find((row) => row.code === 'TARJETA');
  if (!cash || !card) throw new Error('Faltan métodos de pago.');

  const sellers = staff.sellers;
  if (sellers.length === 0) {
    throw new Error('Ningún vendedor con cuenta: nadie puede cobrar.');
  }

  // La existencia de verdad, ya con las compras dentro. Se lleva en memoria y
  // se descuenta al vender: preguntarle al inventario en cada línea serían
  // cientos de consultas para saber algo que la siembra ya sabe.
  const balances = await ctx.dataSource.query<
    { sku: string; quantity: string }[]
  >(
    `SELECT v.sku, coalesce(sum(b.quantity), 0)::text AS quantity
       FROM product_variants v
       LEFT JOIN inventory_balances b ON b.product_variant_id = v.id
      WHERE v.store_id = $1
      GROUP BY v.sku`,
    [ctx.storeId],
  );
  const stock = new Map<string, number>(
    balances.map((row) => [row.sku, Number(row.quantity)]),
  );

  const random = makeRandom(918273);
  const shifts: Shift[] = [];

  /**
   * Los abonos, programados para un día futuro del recorrido.
   *
   * **Un abono en efectivo exige una caja abierta**, y con razón: la plata entra
   * a la gaveta y tiene que quedar registrada o el arqueo del turno no cuadra.
   * Así que no se pueden cobrar al final, cuando todos los turnos están
   * cerrados; se programan para un día posterior a la venta y se cobran dentro
   * del turno de ese día. Es además lo que pasa en el mostrador: el cliente
   * llega el jueves y abona con la caja abierta.
   *
   * La clave es "cuántos días atrás", que es como recorre el bucle.
   */
  const scheduled = new Map<
    number,
    Array<{ customerUuid: string; amount: number; saleUuid: string }>
  >();
  /** Las ventas fiadas, para abonarlas después. */
  const credited: Array<{
    uuid: string;
    total: number;
    /** Cuántos días atrás se hizo, para fechar el abono después de ella. */
    back: number;
    customerUuid: string;
  }> = [];

  let saleCount = 0;
  let creditTotal = 0;
  let collected = 0;

  // ─── Día por día, hacia atrás ─────────────────────────────────────────────

  for (let back = 29; back >= 0; back -= 1) {
    const date = daysAgo(ctx.timezone, back);
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    // Domingo cerrado. Una ferretería de barrio no abre el domingo, y un mes
    // sin un solo día en blanco se nota falso en la serie del informe.
    if (weekday === 0) continue;

    for (const [index, seller] of sellers.entries()) {
      if (!seller.scope || seller.userId === null) continue;

      const register = registers[index % registers.length];

      // Cada vendedor en su caja. Dos turnos abiertos a la vez sobre la misma
      // caja los rechaza el servicio, y con razón: la gaveta es una.
      const session = await sessions.open(seller.scope, seller.userId, {
        storeUuid: ctx.storeUuid,
        cashRegisterUuid: register.uuid,
        openingAmount: 2000,
      });

      const perDay = pickInt(random, 2, 5);
      let drawer = 2000;

      for (let n = 0; n < perDay; n += 1) {
        const cart = buildCart(random, catalog, stock);
        // Si no quedó nada que vender, no se inventa una venta vacía.
        if (cart.items.length === 0) continue;
        const total = cart.total;
        const roll = random();

        // ─── Cómo se paga ─────────────────────────────────────────────────
        //
        // Uno de cada diez se fía, y solo a quien tiene crédito: fiarle a quien
        // no lo tiene lo rechaza el servicio, que es lo correcto. Dos de cada
        // diez van con tarjeta, y esos **no entran a la gaveta** — el arqueo del
        // turno no los cuenta, que es justo lo que hace que el arqueo signifique
        // algo.
        const onCredit = roll > 0.9 && partners.creditCustomerKeys.length > 0;
        const byCard = !onCredit && roll > 0.7;

        const customerKey = onCredit
          ? pickOne(random, partners.creditCustomerKeys)
          : null;

        const receipt = await checkout.createSale(
          seller.scope,
          seller.userId,
          ctx.ownerTenantId,
          {
            storeUuid: ctx.storeUuid,
            branchUuid: ctx.branchUuid,
            items: cart.items,
            ...(customerKey
              ? {
                  customerUuid: partners.customerByKey.get(customerKey),
                  payments: [],
                  creditAmount: total,
                  // A treinta días, como se fía en una ferretería.
                  creditDueDate: daysAgo(ctx.timezone, back - 30),
                }
              : {
                  payments: [
                    {
                      paymentMethodUuid: byCard ? card.uuid : cash.uuid,
                      amount: total,
                      ...(byCard && {
                        reference: `AUT-${pickInt(random, 100000, 999999)}`,
                      }),
                    },
                  ],
                }),
          },
        );

        const hour = 8 + Math.floor((n / perDay) * 9);
        const minute = pickInt(random, 0, 59);
        const instant = instantAt(
          ctx.timezone,
          date,
          `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`,
        );

        await retimeSale(ctx, receipt.uuid, instant);

        if (customerKey) {
          const customerUuid = partners.customerByKey.get(customerKey) ?? '';
          credited.push({ uuid: receipt.uuid, total, back, customerUuid });
          creditTotal += total;

          // Dos de cada tres se abonan; la tercera queda abierta, que es la
          // cartera que la pantalla de cobranza tiene que enseñar. De las que
          // se abonan, una va a medias —y esa es la que hace interesante la
          // comisión al cobrar: comisiona el cuarenta por ciento—.
          const rank = credited.length - 1;
          if (rank % 3 !== 2) {
            const payDay = back - pickInt(random, 2, 4);
            if (payDay >= 0) {
              const amount = money(total * (rank % 2 === 0 ? 0.4 : 1));
              const queue = scheduled.get(payDay) ?? [];
              queue.push({ customerUuid, amount, saleUuid: receipt.uuid });
              scheduled.set(payDay, queue);
            }
          }
        } else if (!byCard) {
          drawer += total;
        }

        saleCount += 1;
      }

      // ─── Los abonos del día ───────────────────────────────────────────────
      //
      // Solo el primer vendedor del día los cobra: el que atiende la caja del
      // mostrador. Cobrarlos dos veces sería cobrar dos veces.
      if (index === 0) {
        for (const payment of scheduled.get(back) ?? []) {
          if (payment.amount <= 0) continue;

          await credit.registerPayment(seller.scope, seller.userId, {
            storeUuid: ctx.storeUuid,
            customerUuid: payment.customerUuid,
            branchUuid: ctx.branchUuid,
            amount: payment.amount,
            paymentMethodUuid: cash.uuid,
            reference: 'Abono en el mostrador',
          });

          // El abono va a la cuenta del cliente —la atribución a cada venta es
          // FIFO, no se elige— así que para refechar se toma el último
          // movimiento de pago de esa cuenta.
          await ctx.dataSource.query(
            `UPDATE customer_credit_transactions
                SET created_at = $2::timestamptz
              WHERE id = (
                SELECT t.id
                  FROM customer_credit_transactions t
                  JOIN customer_credit_accounts a ON a.id = t.credit_account_id
                  JOIN customers c ON c.id = a.customer_id
                 WHERE c.uuid = $1::uuid
                   AND t.transaction_type = 'PAYMENT'
                 ORDER BY t.id DESC
                 LIMIT 1
              )`,
            [payment.customerUuid, instantAt(ctx.timezone, date, '11:20:00')],
          );

          drawer += payment.amount;
          collected += payment.amount;
        }
      }

      // ─── Cerrar el turno ──────────────────────────────────────────────────
      //
      // Se cuenta **casi** lo esperado: un par de veces sobra o falta algo,
      // como en cualquier gaveta. Un mes de arqueos exactos hace que la
      // pantalla de diferencias no tenga nada que decir.
      const slip = random() > 0.85 ? pickInt(random, -60, 60) : 0;

      await sessions.close(seller.scope, seller.userId, false, {
        storeUuid: ctx.storeUuid,
        cashSessionUuid: session.uuid,
        countedAmount: money(drawer + slip),
        ...(slip !== 0 && {
          notes:
            slip > 0
              ? 'Sobró: parece que alguien no cobró un cambio.'
              : 'Faltó: se dio un cambio de más en la tarde.',
        }),
      });

      await retimeShift(
        ctx,
        session.uuid,
        instantAt(ctx.timezone, date, '07:45:00'),
        instantAt(ctx.timezone, date, '18:15:00'),
      );

      shifts.push({ sessionUuid: session.uuid, seller, date });
    }
  }

  ctx.log('ventas', `${saleCount} ventas en ${shifts.length} turnos de caja`);

  // ─── Los abonos del fiado ─────────────────────────────────────────────────
  //
  // Dos de cada tres fiadas reciben un abono parcial; el resto queda abierta.
  // Es lo que hace que la comisión al cobrar tenga algo que calcular: una venta
  // fiada al cuarenta por ciento cobrado comisiona el cuarenta por ciento.

  // ─── Dos ventas a medias ──────────────────────────────────────────────────
  //
  // `sale_sellers` se escribe a mano porque **el punto de venta todavía no
  // pregunta quién vendió**: la atribución normal va por `employee_users`, o sea
  // por la cuenta que registró la venta. Sin estas dos filas, el reparto por
  // porcentaje —`allocation_percentage`, que el motor de comisiones sí
  // implementa— se queda sin un solo caso vivo en toda la demo.
  //
  // Sesenta y cuarenta: el que atendió y el que fue a la bodega a bajar el
  // material. Es la venta grande de la obra, la que se hace entre dos.
  const shared = await ctx.dataSource.query<{ id: string; number: string }[]>(
    `SELECT id::text AS id, sale_number AS number
       FROM sales
      WHERE store_id = $1 AND credit_amount = 0
      ORDER BY total DESC
      LIMIT 2`,
    [ctx.storeId],
  );

  const pair = staff.sellers.slice(0, 2);
  if (shared.length === 2 && pair.length === 2) {
    for (const sale of shared) {
      await ctx.dataSource.query(
        `INSERT INTO sale_sellers
           (sale_id, employee_id, is_primary, allocation_percentage)
         SELECT $1, e.id, x.principal, x.parte
           FROM (VALUES ($2::uuid, true, 60), ($3::uuid, false, 40))
                AS x(uuid, principal, parte)
           JOIN employees e ON e.uuid = x.uuid
         ON CONFLICT DO NOTHING`,
        [Number(sale.id), pair[0].employeeUuid, pair[1].employeeUuid],
      );
    }

    ctx.log(
      'ventas',
      `2 ventas a medias entre ${pair[0].name} y ${pair[1].name}, 60/40`,
    );
  }

  ctx.log(
    'fiado',
    `${credited.length} ventas al crédito por C$ ${creditTotal.toFixed(2)}, cobrado C$ ${collected.toFixed(2)}`,
  );

  return {
    sales: saleCount,
    credit: credited.length,
    collected,
    shifts: shifts.length,
  };
};
