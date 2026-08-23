/**
 * Auditoría del flujo de una tienda.
 *
 * **No comprueba que los servicios respondan: comprueba que las cifras de un
 * módulo coincidan con las del de al lado.** Un módulo puede estar perfecto por
 * dentro y contradecir al vecino, y eso es lo que un dueño descubre el día que
 * cierra el mes — no el día que se escribió el código.
 *
 * Cada bloque es una invariante que tiene que cumplirse en **cualquier** tienda,
 * no solo en la de demostración. Por defecto corre contra la demo porque es la
 * que tiene un mes de operación de todos los módulos a la vez, pero acepta el
 * nombre de otra:
 *
 * ```bash
 * yarn audit:store
 * yarn audit:store "Ferretería El Martillo"
 * ```
 *
 * Sale con código 1 si alguna falla, para que sirva en una tubería.
 *
 * ## Qué ha encontrado
 *
 * La invariante de "la bodega coincide con la cuenta de inventario" destapó que
 * la existencia inicial del catálogo nunca entraba a los libros: C$ 19 561 de
 * mercadería contra −176 478 en la cuenta de inventario. Ninguna prueba de un
 * módulo suelto lo habría visto, porque los dos módulos estaban bien por
 * separado.
 */
import { DataSource } from 'typeorm';

import { DEMO } from './data';
import { openApp } from './context';

interface Check {
  area: string;
  label: string;
  ok: boolean;
  detail: string;
}

const run = async (): Promise<void> => {
  const storeName = process.argv[2] ?? DEMO.storeName;
  const app = await openApp();
  const ds = app.get(DataSource);
  const checks: Check[] = [];

  const add = (
    area: string,
    label: string,
    ok: boolean,
    detail: string,
  ): void => {
    checks.push({ area, label, ok, detail });
  };

  /** Una consulta que devuelve una sola fila con una sola cifra. */
  const one = async (sql: string, params: unknown[] = []): Promise<number> => {
    const [row] = await ds.query<Record<string, string>[]>(sql, params);
    return Number(Object.values(row ?? {})[0] ?? 0);
  };

  const text = async (sql: string, params: unknown[] = []): Promise<string> => {
    const [row] = await ds.query<Record<string, string>[]>(sql, params);
    return String(Object.values(row ?? {})[0] ?? '');
  };

  try {
    const storeId = await one(`SELECT id FROM stores WHERE name = $1`, [
      storeName,
    ]);
    if (!storeId) throw new Error(`No existe la tienda ${storeName}.`);

    // ═══ Contabilidad ═══════════════════════════════════════════════════════

    const unbalanced = await one(
      `SELECT coalesce(sum(l.debit - l.credit), 0)
         FROM journal_entry_lines l
         JOIN journal_entries j ON j.id = l.journal_entry_id
        WHERE j.store_id = $1 AND j.status = 'POSTED'`,
      [storeId],
    );
    add(
      'contabilidad',
      'cargos y abonos suman cero',
      Math.round(unbalanced * 100) === 0,
      `descuadre ${unbalanced.toFixed(2)}`,
    );

    // No basta con que el total cuadre: dos asientos descuadrados en sentidos
    // opuestos se compensan entre sí y el total sale limpio.
    const crooked = await one(
      `SELECT count(*) FROM (
         SELECT j.id FROM journal_entries j
           JOIN journal_entry_lines l ON l.journal_entry_id = j.id
          WHERE j.store_id = $1 AND j.status = 'POSTED'
          GROUP BY j.id
         HAVING round(sum(l.debit), 2) <> round(sum(l.credit), 2)
       ) q`,
      [storeId],
    );
    add(
      'contabilidad',
      'ningún asiento suelto está descuadrado',
      crooked === 0,
      `${crooked} descuadrados`,
    );

    const assets = await one(
      `SELECT coalesce(sum(l.debit - l.credit), 0)
         FROM journal_entry_lines l
         JOIN journal_entries j ON j.id = l.journal_entry_id
         JOIN accounts a ON a.id = l.account_id
        WHERE j.store_id = $1 AND j.status = 'POSTED'
          AND a.account_type = 'ASSET'`,
      [storeId],
    );
    const liabilities = await one(
      `SELECT coalesce(sum(l.credit - l.debit), 0)
         FROM journal_entry_lines l
         JOIN journal_entries j ON j.id = l.journal_entry_id
         JOIN accounts a ON a.id = l.account_id
        WHERE j.store_id = $1 AND j.status = 'POSTED'
          AND a.account_type IN ('LIABILITY', 'EQUITY')`,
      [storeId],
    );
    const result = await one(
      `SELECT coalesce(sum(l.credit - l.debit), 0)
         FROM journal_entry_lines l
         JOIN journal_entries j ON j.id = l.journal_entry_id
         JOIN accounts a ON a.id = l.account_id
        WHERE j.store_id = $1 AND j.status = 'POSTED'
          AND a.account_type IN ('REVENUE', 'EXPENSE')`,
      [storeId],
    );
    add(
      'contabilidad',
      'activo = pasivo + patrimonio + resultado',
      Math.round((assets - liabilities - result) * 100) === 0,
      `${assets.toFixed(2)} = ${liabilities.toFixed(2)} + ${result.toFixed(2)}`,
    );

    const duplicated = await one(
      `SELECT count(*) FROM (
         SELECT source_type, source_id FROM journal_entries
          WHERE store_id = $1 AND source_id IS NOT NULL
          GROUP BY source_type, source_id HAVING count(*) > 1
       ) q`,
      [storeId],
    );
    add(
      'contabilidad',
      'ningún documento se contabilizó dos veces',
      duplicated === 0,
      `${duplicated} repetidos`,
    );

    // ═══ Inventario ═════════════════════════════════════════════════════════

    const warehouse = await one(
      `SELECT coalesce(sum(b.quantity * v.cost_price), 0)
         FROM inventory_balances b
         JOIN product_variants v ON v.id = b.product_variant_id
        WHERE b.store_id = $1`,
      [storeId],
    );
    const booked = await one(
      `SELECT coalesce(sum(l.debit - l.credit), 0)
         FROM journal_entry_lines l
         JOIN journal_entries j ON j.id = l.journal_entry_id
         JOIN accounts a ON a.id = l.account_id
        WHERE j.store_id = $1 AND j.status = 'POSTED' AND a.code LIKE '1104%'`,
      [storeId],
    );
    add(
      'inventario',
      'la bodega coincide con la cuenta de inventario',
      Math.round((warehouse - booked) * 100) === 0,
      `bodega ${warehouse.toFixed(2)} · libros ${booked.toFixed(2)}`,
    );

    const negative = await one(
      `SELECT count(*) FROM inventory_balances
        WHERE store_id = $1 AND quantity < 0`,
      [storeId],
    );
    add(
      'inventario',
      'ninguna existencia quedó en negativo',
      negative === 0,
      `${negative} en negativo`,
    );

    // El saldo no es un número que se escribe: es la suma de lo que se movió.
    const drift = await one(
      `SELECT count(*) FROM (
         SELECT b.product_variant_id
           FROM inventory_balances b
           LEFT JOIN (
             SELECT product_variant_id, store_branch_id, sum(quantity) AS movido
               FROM inventory_movements WHERE store_id = $1
              GROUP BY product_variant_id, store_branch_id
           ) m ON m.product_variant_id = b.product_variant_id
              AND m.store_branch_id = b.store_branch_id
          WHERE b.store_id = $1
            AND round(b.quantity, 3) <> round(coalesce(m.movido, 0), 3)
       ) q`,
      [storeId],
    );
    add(
      'inventario',
      'el saldo de cada variante es la suma de sus movimientos',
      drift === 0,
      `${drift} descuadradas`,
    );

    // ═══ Caja ═══════════════════════════════════════════════════════════════

    const badShift = await one(
      `SELECT count(*) FROM cash_register_sessions s
         JOIN cash_registers r ON r.id = s.cash_register_id
        WHERE r.store_id = $1 AND s.status = 'CLOSED'
          AND round(coalesce(s.difference_amount, 0), 2)
              <> round(coalesce(s.counted_amount, 0)
                       - coalesce(s.expected_amount, 0), 2)`,
      [storeId],
    );
    add(
      'caja',
      'la diferencia de cada arqueo es contado menos esperado',
      badShift === 0,
      `${badShift} mal calculados`,
    );

    const openShifts = await one(
      `SELECT count(*) FROM cash_register_sessions s
         JOIN cash_registers r ON r.id = s.cash_register_id
        WHERE r.store_id = $1 AND s.status = 'OPEN'
          AND (s.opened_at AT TIME ZONE $2)::date
              < (CURRENT_TIMESTAMP AT TIME ZONE $2)::date`,
      [storeId, DEMO.timezone],
    );
    add(
      'caja',
      'no quedaron turnos abiertos de días pasados',
      openShifts === 0,
      `${openShifts} abiertos`,
    );

    const orphanCash = await one(
      `SELECT count(*) FROM cash_movements m
         JOIN cash_register_sessions s ON s.id = m.cash_session_id
         JOIN cash_registers r ON r.id = s.cash_register_id
        WHERE r.store_id = $1 AND m.movement_type = 'SALE'
          AND m.sale_payment_id IS NULL`,
      [storeId],
    );
    add(
      'caja',
      'todo efectivo de venta apunta a su cobro',
      orphanCash === 0,
      `${orphanCash} sin enlace`,
    );

    // ═══ Ventas ═════════════════════════════════════════════════════════════

    const badTotals = await one(
      `SELECT count(*) FROM sales s
        WHERE s.store_id = $1
          AND round(s.total, 2)
              <> round(s.subtotal + s.tax_total - s.discount_total, 2)`,
      [storeId],
    );
    add(
      'ventas',
      'el total de cada venta es subtotal + impuesto − descuento',
      badTotals === 0,
      `${badTotals} mal sumadas`,
    );

    const badLines = await one(
      `SELECT count(*) FROM (
         SELECT s.id FROM sales s
           JOIN sale_items i ON i.sale_id = s.id
          WHERE s.store_id = $1
          GROUP BY s.id, s.subtotal
         HAVING round(sum(i.subtotal), 2) <> round(s.subtotal, 2)
       ) q`,
      [storeId],
    );
    add(
      'ventas',
      'el subtotal de la venta es la suma de sus líneas',
      badLines === 0,
      `${badLines} descuadradas`,
    );

    /*
     * `paid_total` es lo **cobrado**, no lo entregado.
     *
     * Los cobros de `sale_payments` guardan lo que el cliente puso sobre el
     * mostrador; `paid_total` guarda lo que se quedó la venta. La diferencia es
     * el vuelto, así que la igualdad es con el vuelto sumado.
     *
     * Este invariante decía `sum(p.amount) = paid_total` y estaba mal, pero no
     * se veía: el sembrador nunca paga de más, así que sin una venta con vuelto
     * las dos formas dan lo mismo. Salió al auditar con billetes de verdad.
     *
     * No se puede «arreglar» al revés guardando lo entregado en `paid_total`:
     * el motor de comisiones lo usa como lo cobrado, y comisionaría el vuelto.
     */
    const badPaid = await one(
      `SELECT count(*) FROM (
         SELECT s.id FROM sales s
           JOIN sale_payments p ON p.sale_id = s.id AND p.status = 'COMPLETED'
          WHERE s.store_id = $1
          GROUP BY s.id, s.paid_total, s.change_total
         HAVING round(sum(p.amount), 2) <> round(s.paid_total + s.change_total, 2)
       ) q`,
      [storeId],
    );
    add(
      'ventas',
      'lo entregado por el cliente es lo cobrado más su vuelto',
      badPaid === 0,
      `${badPaid} descuadradas`,
    );

    // Sin restar el vuelto: `paid_total` ya viene neto de él, y restarlo otra
    // vez lo contaba dos veces.
    const badCredit = await one(
      `SELECT count(*) FROM sales s
        WHERE s.store_id = $1 AND s.status <> 'DRAFT'
          AND round(s.paid_total + s.credit_amount, 2) <> round(s.total, 2)`,
      [storeId],
    );
    add(
      'ventas',
      'lo pagado más lo fiado cuadra con el total',
      badCredit === 0,
      `${badCredit} descuadradas`,
    );

    // ═══ Fiado ══════════════════════════════════════════════════════════════

    const badBalance = await one(
      `SELECT count(*) FROM (
         SELECT a.id FROM customer_credit_accounts a
           LEFT JOIN (
             SELECT credit_account_id,
                    sum(CASE WHEN transaction_type = 'CHARGE' THEN amount
                             ELSE -amount END) AS saldo
               FROM customer_credit_transactions
              GROUP BY credit_account_id
           ) t ON t.credit_account_id = a.id
          WHERE a.store_id = $1
            AND round(a.current_balance, 2) <> round(coalesce(t.saldo, 0), 2)
       ) q`,
      [storeId],
    );
    add(
      'fiado',
      'el saldo de cada cuenta es la suma de sus movimientos',
      badBalance === 0,
      `${badBalance} descuadradas`,
    );

    const negativeDebt = await one(
      `SELECT count(*) FROM customer_credit_accounts
        WHERE store_id = $1 AND current_balance < 0`,
      [storeId],
    );
    add(
      'fiado',
      'ninguna cuenta quedó con saldo negativo',
      negativeDebt === 0,
      `${negativeDebt} en negativo`,
    );

    const receivable = await one(
      `SELECT coalesce(sum(current_balance), 0)
         FROM customer_credit_accounts WHERE store_id = $1`,
      [storeId],
    );
    const bookedReceivable = await one(
      `SELECT coalesce(sum(l.debit - l.credit), 0)
         FROM journal_entry_lines l
         JOIN journal_entries j ON j.id = l.journal_entry_id
         JOIN accounts a ON a.id = l.account_id
        WHERE j.store_id = $1 AND j.status = 'POSTED' AND a.code LIKE '1103%'`,
      [storeId],
    );
    add(
      'fiado',
      'la cartera coincide con cuentas por cobrar en los libros',
      Math.round((receivable - bookedReceivable) * 100) === 0,
      `cartera ${receivable.toFixed(2)} · libros ${bookedReceivable.toFixed(2)}`,
    );

    // ═══ Devoluciones ═══════════════════════════════════════════════════════

    const overReturned = await one(
      `SELECT count(*) FROM (
         SELECT i.id FROM sale_items i
           JOIN sales s ON s.id = i.sale_id
           JOIN sale_return_items ri ON ri.sale_item_id = i.id
           JOIN sale_returns r ON r.id = ri.return_id AND r.status = 'COMPLETED'
          WHERE s.store_id = $1
          GROUP BY i.id, i.quantity
         HAVING sum(ri.quantity) > i.quantity
       ) q`,
      [storeId],
    );
    add(
      'devoluciones',
      'nunca se devolvió más de lo vendido',
      overReturned === 0,
      `${overReturned} pasadas de cantidad`,
    );

    const returns = await one(
      `SELECT count(*) FROM sale_returns
        WHERE store_id = $1 AND status = 'COMPLETED'`,
      [storeId],
    );
    const returnEntries = await one(
      `SELECT count(*) FROM journal_entries
        WHERE store_id = $1 AND source_type = 'SALE_RETURN'
          AND status = 'POSTED'`,
      [storeId],
    );
    add(
      'devoluciones',
      'cada devolución tiene su asiento',
      returns === returnEntries,
      `${returns} devoluciones · ${returnEntries} asientos`,
    );

    // ═══ Comisiones ═════════════════════════════════════════════════════════

    const withoutPlan = await one(
      `SELECT count(*) FROM commission_entries ce
        WHERE ce.store_id = $1
          AND NOT EXISTS (
            SELECT 1 FROM employee_commission_plans ecp
             WHERE ecp.employee_id = ce.employee_id
          )`,
      [storeId],
    );
    add(
      'comisiones',
      'ninguna comisión es de alguien sin plan',
      withoutPlan === 0,
      `${withoutPlan} huérfanas`,
    );

    // El veinte por ciento es el techo de cordura: por encima casi siempre hay
    // una regla aplicándose dos veces.
    const overRate = await one(
      `SELECT count(*) FROM commission_entries
        WHERE store_id = $1 AND base_amount > 0
          AND abs(commission_amount) > base_amount * 0.20`,
      [storeId],
    );
    add(
      'comisiones',
      'ninguna comisión pasa del 20 % de su base',
      overRate === 0,
      `${overRate} sospechosas`,
    );

    const paidWithoutSettlement = await one(
      `SELECT count(*) FROM commission_entries
        WHERE store_id = $1 AND status = 'PAID' AND settlement_id IS NULL`,
      [storeId],
    );
    add(
      'comisiones',
      'nada está pagado sin su liquidación',
      paidWithoutSettlement === 0,
      `${paidWithoutSettlement} sin documento`,
    );

    const badSettlement = await one(
      `SELECT count(*) FROM (
         SELECT s.id FROM commission_settlements s
           JOIN commission_entries e ON e.settlement_id = s.id
          WHERE s.store_id = $1 AND s.status <> 'CANCELLED'
          GROUP BY s.id, s.total_amount
         HAVING round(sum(e.commission_amount), 2) <> round(s.total_amount, 2)
       ) q`,
      [storeId],
    );
    add(
      'comisiones',
      'el total de cada liquidación es la suma de sus comisiones',
      badSettlement === 0,
      `${badSettlement} descuadradas`,
    );

    // ═══ Compras y gastos ═══════════════════════════════════════════════════

    const overpaidPurchase = await one(
      `SELECT count(*) FROM (
         SELECT p.id FROM purchases p
           JOIN purchase_payments pp ON pp.purchase_id = p.id
          WHERE p.store_id = $1
          GROUP BY p.id, p.total
         HAVING round(sum(pp.amount), 2) > round(p.total, 2) + 0.01
       ) q`,
      [storeId],
    );
    add(
      'compras',
      'ninguna factura se pagó por encima de su total',
      overpaidPurchase === 0,
      `${overpaidPurchase} sobrepagadas`,
    );

    const overpaidExpense = await one(
      `SELECT count(*) FROM (
         SELECT e.id FROM expenses e
           JOIN expense_payments ep ON ep.expense_id = e.id
          WHERE e.store_id = $1
          GROUP BY e.id, e.total
         HAVING round(sum(ep.amount), 2) > round(e.total, 2) + 0.01
       ) q`,
      [storeId],
    );
    add(
      'gastos',
      'ningún gasto se pagó por encima de su total',
      overpaidExpense === 0,
      `${overpaidExpense} sobrepagados`,
    );

    const paidUnapproved = await one(
      `SELECT count(*) FROM expenses e
        WHERE e.store_id = $1 AND e.status = 'PAID' AND e.approved_by IS NULL`,
      [storeId],
    );
    add(
      'gastos',
      'nada se pagó sin aprobarse antes',
      paidUnapproved === 0,
      `${paidUnapproved} sin aprobación`,
    );

    // ═══ Personal ═══════════════════════════════════════════════════════════

    // Lo que bloquea la entrada es **la membresía**, no la fila de `users`:
    // `JwtStrategy` exige `users_tenants.status = 'ACTIVE'`. Y tiene que ser así
    // —quien trabaja en dos tiendas y sale de una no puede quedar fuera de la
    // otra— así que la fila del usuario se queda activa a propósito.
    const activeAccess = await one(
      `SELECT count(*) FROM employees e
         JOIN employee_users eu ON eu.employee_id = e.id
         JOIN users_tenants ut ON ut.user_id = eu.user_id
        WHERE e.store_id = $1 AND e.status = 'TERMINATED'
          AND ut.status = 'ACTIVE' AND ut.is_owner = false`,
      [storeId],
    );
    add(
      'personal',
      'a quien salió se le desactivó la membresía',
      activeAccess === 0,
      `${activeAccess} con membresía activa`,
    );

    const negativeWorked = await one(
      `SELECT count(*) FROM employee_attendance a
         JOIN employees e ON e.id = a.employee_id
        WHERE e.store_id = $1 AND a.worked_minutes < 0`,
      [storeId],
    );
    add(
      'personal',
      'ninguna jornada tiene minutos negativos',
      negativeWorked === 0,
      `${negativeWorked} negativas`,
    );

    const overlapping = await one(
      `SELECT count(*) FROM (
         SELECT ecp.employee_id FROM employee_commission_plans ecp
           JOIN employees e ON e.id = ecp.employee_id
          WHERE e.store_id = $1 AND ecp.is_active
            AND (ecp.valid_to IS NULL OR ecp.valid_to >= CURRENT_DATE)
          GROUP BY ecp.employee_id HAVING count(*) > 1
       ) q`,
      [storeId],
    );
    add(
      'personal',
      'nadie tiene dos planes de comisión a la vez',
      overlapping === 0,
      `${overlapping} con solape`,
    );

    // ═══ Documentos ═════════════════════════════════════════════════════════

    for (const [table, column, label] of [
      ['sales', 'sale_number', 'venta'],
      ['journal_entries', 'entry_number', 'asiento'],
      ['sale_returns', 'return_number', 'devolución'],
    ] as const) {
      const dup = await one(
        `SELECT count(*) FROM (
           SELECT ${column} FROM ${table} WHERE store_id = $1
            GROUP BY ${column} HAVING count(*) > 1
         ) q`,
        [storeId],
      );
      add(
        'documentos',
        `ningún número de ${label} está repetido`,
        dup === 0,
        `${dup} repetidos`,
      );
    }

    const tmp = await one(
      `SELECT count(*) FROM journal_entries
        WHERE store_id = $1 AND entry_number LIKE 'TMP-%'`,
      [storeId],
    );
    add(
      'documentos',
      'ningún asiento quedó con número provisional',
      tmp === 0,
      `${tmp} sin numerar`,
    );

    // ═══ La tienda puede operar ═════════════════════════════════════════════

    const methods = await one(
      `SELECT count(*) FROM payment_methods WHERE store_id = $1 AND is_active`,
      [storeId],
    );
    add(
      'tienda',
      'tiene métodos de pago para poder cobrar',
      methods >= 1,
      `${methods} activos`,
    );

    const registers = await one(
      `SELECT count(*) FROM cash_registers WHERE store_id = $1 AND is_active`,
      [storeId],
    );
    add(
      'tienda',
      'tiene cajas registradoras para abrir turno',
      registers >= 1,
      `${registers} activas`,
    );

    const period = await text(
      `SELECT status::text FROM accounting_periods
        WHERE store_id = $1 ORDER BY start_date DESC LIMIT 1`,
      [storeId],
    );
    add(
      'tienda',
      'el período contable está abierto para seguir operando',
      period === 'OPEN' || period === '',
      period || 'sin contabilidad activa',
    );

    const pending = await one(
      `SELECT count(*) FROM sales s
        WHERE s.store_id = $1 AND s.status <> 'DRAFT'
          AND EXISTS (SELECT 1 FROM accounting_periods p WHERE p.store_id = $1)
          AND NOT EXISTS (
            SELECT 1 FROM journal_entries j
             WHERE j.store_id = s.store_id AND j.source_type = 'SALE'
               AND j.source_id = s.id::text
          )`,
      [storeId],
    );
    add(
      'tienda',
      'ninguna venta quedó fuera del libro',
      pending === 0,
      `${pending} sin contabilizar`,
    );

    // ─── El informe ──────────────────────────────────────────────────────────

    const areas = [...new Set(checks.map((row) => row.area))];
    const failed = checks.filter((row) => !row.ok);

    console.log(`\n${'═'.repeat(70)}`);
    console.log(`  AUDITORÍA DEL FLUJO — ${storeName}`);
    console.log('═'.repeat(70));

    for (const area of areas) {
      const rows = checks.filter((row) => row.area === area);
      const bad = rows.filter((row) => !row.ok).length;
      console.log(
        `\n  ${area.toUpperCase()}  ${bad === 0 ? 'todo cuadra' : `${bad} FALLAN`}`,
      );
      for (const row of rows) {
        console.log(`    ${row.ok ? '·' : 'x'} ${row.label} — ${row.detail}`);
      }
    }

    console.log(`\n${'═'.repeat(70)}`);
    console.log(
      `  ${checks.length - failed.length} de ${checks.length} invariantes se cumplen`,
    );
    if (failed.length > 0) {
      console.log('\n  FALLAN:');
      failed.forEach((row) =>
        console.log(`    · [${row.area}] ${row.label} — ${row.detail}`),
      );
    }
    console.log('═'.repeat(70));

    if (failed.length > 0) process.exitCode = 1;
  } finally {
    await app.close();
  }
};

run().catch((error: unknown) => {
  console.error(
    `\nLa auditoría se cayó: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
