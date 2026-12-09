import { PaymentMethod } from '../../../sales/entities/payment-method.entity';
import { Purchase } from '../../../purchases/entities/purchase.entity';
import { PurchaseBillingService } from '../../../purchases/services/purchase-billing.service';
import { PurchaseOrdersService } from '../../../purchases/services/purchase-orders.service';
import { CatalogIndex } from './catalog.seed';
import { PartnerIndex } from './partners.seed';
import { DemoContext, daysAgo, requireUuid } from './context';

/**
 * Las compras: pedido, entrada de mercadería, factura y pago.
 *
 * **Se siembra el recorrido completo y no solo el resultado.** Una factura de
 * compra suelta deja el inventario sin su entrada y la cuenta por pagar sin
 * documento; el pedido sin recepción deja al proveedor esperando. Lo que hace
 * creíble el módulo es que las cuatro piezas existan y se enlacen.
 *
 * Tres compras, cada una en un punto distinto del recorrido, que es como está
 * siempre una ferretería de verdad:
 *
 * 1. **Cerrada y pagada.** Ferrodistribuidora, hace tres semanas.
 * 2. **Recibida y facturada, sin pagar.** Electrosuministros, a quince días.
 *    Es la que aparece en "por pagar".
 * 3. **Pedido enviado, sin recibir.** Don Pedro con la arena. Es la que
 *    aparece como mercadería en camino.
 */

/** Qué se le compra a cada proveedor. Coherente con lo que vende la tienda. */
const BASKETS: Record<string, Array<{ sku: string; quantity: number }>> = {
  ferrodistribuidora: [
    { sku: 'HERR-MART-16', quantity: 12 },
    { sku: 'HERR-ALIC-8', quantity: 10 },
    { sku: 'HERR-CINT-5', quantity: 15 },
    { sku: 'FIJA-TORN-2', quantity: 40 },
  ],
  electrosuministros: [
    { sku: 'ELEC-CABL-12', quantity: 200 },
    { sku: 'ELEC-TOMA-DP', quantity: 30 },
    { sku: 'ELEC-FOCO-LED9', quantity: 50 },
    { sku: 'ELEC-BREK-20', quantity: 12 },
  ],
  donpedro: [
    { sku: 'CONS-AREN-M3', quantity: 8 },
    { sku: 'CONS-BLOQ-6', quantity: 200 },
  ],
};

/** El costo con el que entra la mercadería, tomado del catálogo. */
const costOf = (sku: string): number => {
  const found = COSTS.get(sku);
  if (found === undefined) throw new Error(`Sin costo para ${sku}`);
  return found;
};

const COSTS = new Map<string, number>();

export const seedPurchases = async (
  ctx: DemoContext,
  catalog: CatalogIndex,
  partners: PartnerIndex,
): Promise<number> => {
  const orders = ctx.get(PurchaseOrdersService);
  const billing = ctx.get(PurchaseBillingService);

  // Los costos salen del catálogo ya sembrado y no de una constante aparte: si
  // alguien cambia el costo de un artículo, la compra lo sigue.
  const variants = await ctx.dataSource.query<
    { sku: string; cost_price: string }[]
  >(`SELECT sku, cost_price FROM product_variants WHERE store_id = $1`, [
    ctx.storeId,
  ]);
  COSTS.clear();
  for (const row of variants) COSTS.set(row.sku, Number(row.cost_price));

  const existing = await ctx.dataSource.getRepository(Purchase).count({
    where: { storeId: ctx.storeId },
  });
  if (existing > 0) {
    ctx.log('compras', `${existing} ya estaban, se salta`);
    return 0;
  }

  const transfer = await ctx.dataSource
    .getRepository(PaymentMethod)
    .findOneOrFail({ where: { storeId: ctx.storeId, code: 'TRANSFER' } });

  const lineOf = (item: { sku: string; quantity: number }) => ({
    variantUuid: catalog.variantBySku.get(item.sku) ?? '',
    quantity: item.quantity,
    unitCost: costOf(item.sku),
  });

  // ─── 1. Cerrada y pagada ──────────────────────────────────────────────────

  const basket1 = BASKETS.ferrodistribuidora;
  const supplier1 = partners.supplierByKey.get('ferrodistribuidora') ?? '';

  const order1 = requireUuid(
    await orders.createOrder(ctx.scope, ctx.ownerUserId, {
      storeUuid: ctx.storeUuid,
      branchUuid: ctx.branchUuid,
      supplierUuid: supplier1,
      expectedDate: daysAgo(ctx.timezone, 21),
      supplierReference: 'COT-4471',
      lines: basket1.map(lineOf),
    }),
    'pedido a Ferrodistribuidora',
  );

  await orders.sendOrder(ctx.scope, order1);
  await orders.confirmOrder(ctx.scope, ctx.ownerUserId, order1);

  const receipt1 = requireUuid(
    await orders.receive(ctx.scope, ctx.ownerUserId, {
      storeUuid: ctx.storeUuid,
      branchUuid: ctx.branchUuid,
      supplierUuid: supplier1,
      orderUuid: order1,
      deliveryReference: 'REM-8891',
      lines: basket1.map(lineOf),
    }),
    'entrada de Ferrodistribuidora',
  );

  const invoice1 = requireUuid(
    await billing.createInvoice(ctx.scope, ctx.ownerUserId, {
      storeUuid: ctx.storeUuid,
      branchUuid: ctx.branchUuid,
      supplierUuid: supplier1,
      receiptUuid: receipt1,
      supplierInvoiceNumber: 'FAC-A-10233',
      purchaseDate: daysAgo(ctx.timezone, 20),
      dueDate: daysAgo(ctx.timezone, -10),
      lines: basket1.map((item) => ({
        variantUuid: catalog.variantBySku.get(item.sku) ?? '',
        quantity: item.quantity,
        unitCost: costOf(item.sku),
      })),
    }),
    'factura de Ferrodistribuidora',
  );

  // Se paga en dos veces, que es como se paga en la práctica: un abono al
  // recibir y el resto cuando entra la venta.
  //
  // **Las dos por transferencia y ninguna en efectivo**, y no por gusto: pagarle
  // a un proveedor con la plata de la gaveta exige una caja abierta, y a esta
  // altura de la siembra todavía no hay ninguna —las compras van antes de las
  // ventas—. Es el guard correcto del servicio: la plata que sale de la gaveta
  // tiene que quedar registrada o el arqueo no cuadra. Y además es lo que hace
  // una ferretería: al distribuidor se le transfiere.
  //
  // Se paga sobre el total real de la factura (con el IVA que calculó el
  // servicio desde el catálogo) y no sobre uno recalculado acá sin IVA: de lo
  // contrario la factura quedaría PARTIALLY_PAID.
  const [{ total: invoice1Total }] = await ctx.dataSource.query<
    Array<{ total: string }>
  >(`SELECT total FROM purchases WHERE uuid = $1 AND store_id = $2`, [
    invoice1,
    ctx.storeId,
  ]);
  const total1 = Number(invoice1Total);

  await billing.pay(ctx.scope, ctx.ownerUserId, {
    storeUuid: ctx.storeUuid,
    uuid: invoice1,
    amount: Math.round(total1 * 0.6 * 100) / 100,
    paymentMethodUuid: transfer.uuid,
    reference: 'TRANSF-55120',
  });

  await billing.pay(ctx.scope, ctx.ownerUserId, {
    storeUuid: ctx.storeUuid,
    uuid: invoice1,
    // El resto exacto y no `total1 × 0,4`: el redondeo de dos pagos
    // porcentuales puede dejar un centavo sin pagar.
    amount:
      Math.round((total1 - Math.round(total1 * 0.6 * 100) / 100) * 100) / 100,
    paymentMethodUuid: transfer.uuid,
    reference: 'TRANSF-55870',
  });

  // ─── 2. Recibida y facturada, sin pagar ───────────────────────────────────

  const basket2 = BASKETS.electrosuministros;
  const supplier2 = partners.supplierByKey.get('electrosuministros') ?? '';

  const receipt2 = requireUuid(
    await orders.receive(ctx.scope, ctx.ownerUserId, {
      storeUuid: ctx.storeUuid,
      branchUuid: ctx.branchUuid,
      supplierUuid: supplier2,
      deliveryReference: 'REM-9042',
      lines: basket2.map(lineOf),
    }),
    'entrada de Electrosuministros',
  );

  await billing.createInvoice(ctx.scope, ctx.ownerUserId, {
    storeUuid: ctx.storeUuid,
    branchUuid: ctx.branchUuid,
    supplierUuid: supplier2,
    receiptUuid: receipt2,
    supplierInvoiceNumber: 'FAC-B-77510',
    purchaseDate: daysAgo(ctx.timezone, 9),
    // Vence en seis días: entra en "por pagar" sin estar vencida todavía.
    dueDate: daysAgo(ctx.timezone, -6),
    lines: basket2.map((item) => ({
      variantUuid: catalog.variantBySku.get(item.sku) ?? '',
      quantity: item.quantity,
      unitCost: costOf(item.sku),
    })),
  });

  // ─── 3. Pedido enviado, sin recibir ───────────────────────────────────────

  const basket3 = BASKETS.donpedro;
  const supplier3 = partners.supplierByKey.get('donpedro') ?? '';

  const order3 = requireUuid(
    await orders.createOrder(ctx.scope, ctx.ownerUserId, {
      storeUuid: ctx.storeUuid,
      branchUuid: ctx.branchUuid,
      supplierUuid: supplier3,
      expectedDate: daysAgo(ctx.timezone, -3),
      notes: 'Arena y bloque para la obra de Los Robles.',
      lines: basket3.map(lineOf),
    }),
    'pedido a don Pedro',
  );
  await orders.sendOrder(ctx.scope, order3);

  ctx.log(
    'compras',
    '3 recorridos: una pagada, una por pagar y un pedido en camino',
  );
  return 3;
};
