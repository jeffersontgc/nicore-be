import { AccountingSetupService } from '../../../accounting/services/accounting-setup.service';
import { PostingService } from '../../../accounting/services/posting.service';
import { DemoContext, daysAgo } from './context';

/**
 * La contabilidad: activarla y contabilizar el mes.
 *
 * **Va al final de la siembra**, y no por comodidad. El motor de asientos barre
 * lo que la tienda **ya registró**: si corriera antes de las ventas, las compras
 * y los gastos, no encontraría nada y el libro quedaría vacío con la
 * contabilidad activa —que es peor que no tenerla, porque parece que sí.
 *
 * **Se activa a mano porque la mayoría de las tiendas no lleva libros.** En la
 * demo se activa siempre: es una tienda de demostración y la contabilidad es uno
 * de los módulos que hay que poder enseñar.
 *
 * **El período no se cierra.** Un período cerrado no admite asientos, y lo
 * primero que hace cualquiera con la demo es registrar una venta más para ver
 * qué pasa. Cerrarlo convertiría esa prueba en un error.
 */

export interface AccountingOutcome {
  activated: boolean;
  entries: number;
  bySource: Array<{ source: string; posted: number; skipped: number }>;
}

export const seedAccounting = async (
  ctx: DemoContext,
): Promise<AccountingOutcome> => {
  const setup = ctx.get(AccountingSetupService);
  const posting = ctx.get(PostingService);

  const wasActive = await setup.isActive(ctx.storeId);

  if (!wasActive) {
    // Siembra el plan de cuentas, los diarios y los enlaces del motor. Es
    // idempotente, así que volver a llamarla es seguro.
    await setup.activate(ctx.scope, ctx.storeUuid);
    ctx.log('contabilidad', 'activada: plan de cuentas, diarios y enlaces');
  } else {
    ctx.log('contabilidad', 'ya estaba activa');
  }

  // ─── El barrido ───────────────────────────────────────────────────────────
  //
  // El rango arranca antes del primer día sembrado para que la existencia
  // inicial del catálogo y las primeras compras entren también: un balance que
  // empieza a mitad de la película no cuadra.

  const results = await posting.post(
    ctx.scope,
    ctx.storeUuid,
    daysAgo(ctx.timezone, 45),
    daysAgo(ctx.timezone, 0),
    ctx.ownerUserId,
  );

  const bySource = results.map((row) => ({
    source: row.label,
    posted: row.posted,
    skipped: row.skipped,
  }));

  const total = bySource.reduce((sum, row) => sum + row.posted, 0);

  // Cada origen corre en su propia transacción: si uno falla —a un artículo le
  // falta el costo, por ejemplo— los demás sí se contabilizan. Por eso se
  // informa origen por origen y no con un "listo".
  for (const row of bySource) {
    if (row.posted > 0 || row.skipped > 0) {
      ctx.log(
        'contabilidad',
        `${row.source}: ${row.posted} asientos${
          row.skipped > 0 ? `, ${row.skipped} ya estaban` : ''
        }`,
      );
    }
  }

  ctx.log('contabilidad', `${total} asientos en total`);

  return { activated: !wasActive, entries: total, bySource };
};
