import { DataSource } from 'typeorm';

import { seedAccounting } from './accounting.seed';
import { seedCatalog } from './catalog.seed';
import { seedCommissions } from './commissions.seed';
import { openApp, log } from './context';
import { DEMO } from './data';
import {
  seedAttendance,
  seedDeliveries,
  seedExpenses,
} from './operations.seed';
import { seedPartners } from './partners.seed';
import { seedPurchases } from './purchases.seed';
import { resetDemo } from './reset.seed';
import { seedSales } from './sales.seed';
import { seedStaff, terminateLeavers } from './staff.seed';
import { seedStore } from './store.seed';

/**
 * Siembra la tienda de demostración completa.
 *
 * ## El orden no es alfabético, es causal
 *
 * Cada paso necesita lo que dejó el anterior, y en dos sitios el orden es la
 * diferencia entre una demo que dice la verdad y una que miente:
 *
 * 1. **Tienda** — dueño, sucursal, plan, módulos, métodos de pago y cajas.
 * 2. **Clientes, proveedores y tasas** — las agendas con las que se opera.
 * 3. **Catálogo** — con su existencia inicial, que es la entrada del inventario.
 * 4. **Personal** — los que venden necesitan cuenta **antes** de vender.
 * 5. **Compras** — entran mercadería y cuentas por pagar.
 * 6. **Ventas** — un mes de turnos de caja, de contado y al fiado, con los abonos.
 * 7. **Gastos, entregas, asistencia y permisos.**
 * 8. **Comisiones** — el devengo va **después de los abonos**: la comisión se gana
 *    al cobrar, y barriendo antes la mitad saldría en cero.
 * 9. **Terminar a quien salió** — después de vender, para que su expediente
 *    tenga ventas y comisiones que se queden.
 * 10. **Contabilidad** — el barrido va **al final**: contabiliza lo que la tienda
 *     ya registró, y antes de las ventas no encontraría nada.
 *
 * ## Se puede volver a correr
 *
 * Cada paso comprueba si lo suyo ya está y se salta. Para empezar de cero,
 * `--fresh` borra la tienda demo entera antes de sembrar.
 */

const seedAll = async (): Promise<void> => {
  const fresh = process.argv.includes('--fresh');
  const app = await openApp();

  try {
    if (fresh) {
      log('inicio', 'con --fresh: se borra la tienda demo antes de sembrar');
      await resetDemo(app.get(DataSource));
    }

    const started = Date.now();

    const ctx = await seedStore(app);
    const partners = await seedPartners(ctx);
    const catalog = await seedCatalog(ctx);
    const staff = await seedStaff(ctx);

    await seedPurchases(ctx, catalog, partners);
    await seedSales(ctx, catalog, partners, staff);

    await seedExpenses(ctx, partners, staff);
    await seedDeliveries(ctx, partners, staff);
    await seedAttendance(ctx, staff);
    await seedCommissions(ctx, catalog, staff);

    await terminateLeavers(ctx, staff);
    await seedAccounting(ctx);

    // ─── El resumen ─────────────────────────────────────────────────────────
    //
    // **Se cuenta la base, no lo que hizo esta corrida.** Al repetir la siembra
    // sobre una tienda ya sembrada cada paso se salta, y un resumen de "lo que
    // hice" decía "0 ventas · 0 asientos" sobre una tienda con doscientas
    // sesenta y cinco ventas. El resumen tiene que describir la tienda.

    const [tally] = await ctx.dataSource.query<
      {
        ventas: string;
        fiado: string;
        comisiones: string;
        asientos: string;
        vendido: string;
      }[]
    >(
      `SELECT (SELECT count(*) FROM sales WHERE store_id = $1)::text AS ventas,
              (SELECT count(*) FROM sales
                WHERE store_id = $1 AND credit_amount > 0)::text AS fiado,
              (SELECT count(*) FROM commission_entries
                WHERE store_id = $1)::text AS comisiones,
              (SELECT count(*) FROM journal_entries
                WHERE store_id = $1)::text AS asientos,
              (SELECT coalesce(sum(total), 0) FROM sales
                WHERE store_id = $1)::text AS vendido`,
      [ctx.storeId],
    );

    const seconds = ((Date.now() - started) / 1000).toFixed(1);

    log('');
    log('listo', `${ctx.storeName} lista en ${seconds} s`);
    log('', `entrá con ${DEMO.ownerEmail} / ${DEMO.ownerPassword}`);
    log(
      '',
      `${tally.ventas} ventas por C$ ${Number(tally.vendido).toFixed(2)} · ` +
        `${tally.fiado} al fiado · ${tally.comisiones} comisiones · ` +
        `${tally.asientos} asientos`,
    );
  } finally {
    await app.close();
  }
};

seedAll().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\nLa siembra falló: ${message}`);
  if (error instanceof Error && error.stack) console.error(error.stack);
  process.exit(1);
});
