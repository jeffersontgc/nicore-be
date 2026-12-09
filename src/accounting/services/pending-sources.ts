/**
 * Lo que falta contabilizar, por origen.
 *
 * Vive en su propio archivo y no dentro de una de las dos clases que lo usan
 * porque **el motor de asientos y la pantalla tienen que estar de acuerdo**. Si
 * la consulta que cuenta los pendientes viviera en el servicio de vistas y la
 * que los recorre en el motor, un día una incluiría los borradores y la otra no,
 * y la pantalla diría "todo contabilizado" con cuarenta ventas fuera del
 * balance. Cada consulta trae `count`, `amount` y las fechas extremas, que es
 * lo que la pantalla necesita para decir "faltan 12 ventas desde el 3 de
 * agosto".
 *
 * Los parámetros son siempre los mismos cuatro, en el mismo orden: `$1` la
 * tienda, `$2` el inicio del rango, `$3` el fin y `$4` la zona horaria de la
 * tienda.
 *
 * **La zona horaria no es un detalle.** Una venta de las siete de la tarde en
 * Managua es `01:00 UTC` del día siguiente, y `completed_at::date` sin
 * convertir la manda al día —y en fin de mes, al período— equivocado. Es la
 * misma conversión que usan los informes del panel: `AT TIME ZONE`.
 */
export interface PendingSource {
  type: string;
  label: string;
  sql: string;
  /**
   * true si la consulta convierte un instante a fecha y necesita `$4`.
   *
   * Compras y gastos filtran por una columna `date` —una fecha, no un
   * instante—, así que no convierten nada. Y Postgres rechaza con `42P18` un
   * parámetro que se enlaza y no se referencia, de modo que a esas dos hay que
   * pasarles tres parámetros y no cuatro.
   */
  needsTimezone: boolean;
}

/** Los parámetros que le tocan a un origen. */
export const paramsFor = (
  source: PendingSource,
  storeId: number,
  from: string,
  to: string,
  timezone: string,
): unknown[] =>
  source.needsTimezone ? [storeId, from, to, timezone] : [storeId, from, to];

/** El `NOT EXISTS` que define "sin contabilizar". Siempre el mismo. */
const unposted = (alias: string, type: string, storeExpr: string): string => `
  NOT EXISTS (
    SELECT 1 FROM journal_entries je
     WHERE je.store_id = ${storeExpr}
       AND je.source_type = '${type}'
       AND je.source_id = ${alias}.id::text
  )`;

export const PENDING_SOURCES: PendingSource[] = [
  {
    type: 'SALE',
    needsTimezone: true,
    label: 'Ventas',
    sql: `
      SELECT count(*)::text AS total, coalesce(sum(s.total), 0) AS amount,
             min((coalesce(s.completed_at, s.created_at) AT TIME ZONE $4)::date)::text AS oldest,
             max((coalesce(s.completed_at, s.created_at) AT TIME ZONE $4)::date)::text AS newest
        FROM sales s
       WHERE s.store_id = $1
         AND s.status NOT IN ('DRAFT', 'CANCELLED')
         AND (coalesce(s.completed_at, s.created_at) AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
         AND ${unposted('s', 'SALE', 's.store_id')}`,
  },
  {
    type: 'SALE_RETURN',
    needsTimezone: true,
    label: 'Devoluciones',
    sql: `
      SELECT count(*)::text AS total, coalesce(sum(r.total), 0) AS amount,
             min((r.created_at AT TIME ZONE $4)::date)::text AS oldest,
             max((r.created_at AT TIME ZONE $4)::date)::text AS newest
        FROM sale_returns r
       WHERE r.store_id = $1
         AND r.status = 'COMPLETED'
         AND (r.created_at AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
         AND ${unposted('r', 'SALE_RETURN', 'r.store_id')}`,
  },
  {
    type: 'PURCHASE',
    needsTimezone: false,
    label: 'Compras',
    sql: `
      SELECT count(*)::text AS total, coalesce(sum(p.total), 0) AS amount,
             min(p.purchase_date)::text AS oldest,
             max(p.purchase_date)::text AS newest
        FROM purchases p
       WHERE p.store_id = $1
         AND p.status NOT IN ('DRAFT', 'CANCELLED')
         AND p.purchase_date BETWEEN $2::date AND $3::date
         AND ${unposted('p', 'PURCHASE', 'p.store_id')}`,
  },
  {
    type: 'PURCHASE_RETURN',
    needsTimezone: true,
    label: 'Devoluciones a proveedores',
    // Solo las devoluciones con `vat_credit_status` (las registradas con IVA).
    sql: `
      SELECT count(*)::text AS total, coalesce(sum(r.total), 0) AS amount,
             min((coalesce(r.completed_at, r.created_at) AT TIME ZONE $4)::date)::text AS oldest,
             max((coalesce(r.completed_at, r.created_at) AT TIME ZONE $4)::date)::text AS newest
        FROM purchase_returns r
       WHERE r.store_id = $1
         AND r.status = 'COMPLETED'
         AND r.vat_credit_status IS NOT NULL
         AND (coalesce(r.completed_at, r.created_at) AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
         AND ${unposted('r', 'PURCHASE_RETURN', 'r.store_id')}`,
  },
  {
    type: 'PURCHASE_PAYMENT',
    needsTimezone: true,
    label: 'Pagos a proveedores',
    sql: `
      SELECT count(*)::text AS total, coalesce(sum(pp.amount), 0) AS amount,
             min((coalesce(pp.paid_at, pp.created_at) AT TIME ZONE $4)::date)::text AS oldest,
             max((coalesce(pp.paid_at, pp.created_at) AT TIME ZONE $4)::date)::text AS newest
        FROM purchase_payments pp
        JOIN purchases p ON p.id = pp.purchase_id
       WHERE p.store_id = $1
         AND pp.status = 'COMPLETED'
         AND (coalesce(pp.paid_at, pp.created_at) AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
         AND ${unposted('pp', 'PURCHASE_PAYMENT', 'p.store_id')}`,
  },
  {
    type: 'EXPENSE',
    needsTimezone: false,
    label: 'Gastos',
    sql: `
      SELECT count(*)::text AS total, coalesce(sum(x.total), 0) AS amount,
             min(x.expense_date)::text AS oldest,
             max(x.expense_date)::text AS newest
        FROM expenses x
       WHERE x.store_id = $1
         AND x.deleted_at IS NULL
         AND x.status NOT IN ('DRAFT', 'CANCELLED')
         AND x.expense_date BETWEEN $2::date AND $3::date
         AND ${unposted('x', 'EXPENSE', 'x.store_id')}`,
  },
  {
    type: 'EXPENSE_PAYMENT',
    needsTimezone: true,
    label: 'Pagos de gastos',
    sql: `
      SELECT count(*)::text AS total, coalesce(sum(ep.amount), 0) AS amount,
             min((coalesce(ep.paid_at, ep.created_at) AT TIME ZONE $4)::date)::text AS oldest,
             max((coalesce(ep.paid_at, ep.created_at) AT TIME ZONE $4)::date)::text AS newest
        FROM expense_payments ep
        JOIN expenses x ON x.id = ep.expense_id
       WHERE x.store_id = $1
         AND ep.status = 'COMPLETED'
         AND (coalesce(ep.paid_at, ep.created_at) AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
         AND ${unposted('ep', 'EXPENSE_PAYMENT', 'x.store_id')}`,
  },
  {
    type: 'IR_WITHHOLDING',
    needsTimezone: false,
    label: 'Retenciones IR',
    // Todas, sin importar el estado actual: una anulada conserva su asiento
    // original y suma el `IR_WITHHOLDING_VOID`.
    sql: `
      SELECT count(*)::text AS total, coalesce(sum(w.amount), 0) AS amount,
             min(w.withheld_on)::text AS oldest,
             max(w.withheld_on)::text AS newest
        FROM ir_withholdings w
       WHERE w.store_id = $1
         AND w.withheld_on BETWEEN $2::date AND $3::date
         AND ${unposted('w', 'IR_WITHHOLDING', 'w.store_id')}`,
  },
  {
    type: 'IR_WITHHOLDING_VOID',
    needsTimezone: false,
    label: 'Retenciones IR anuladas',
    sql: `
      SELECT count(*)::text AS total, coalesce(sum(w.amount), 0) AS amount,
             min(w.voided_on)::text AS oldest,
             max(w.voided_on)::text AS newest
        FROM ir_withholdings w
       WHERE w.store_id = $1
         AND w.status = 'VOIDED'
         AND w.voided_on BETWEEN $2::date AND $3::date
         AND ${unposted('w', 'IR_WITHHOLDING_VOID', 'w.store_id')}`,
  },
  {
    type: 'CREDIT_PAYMENT',
    needsTimezone: true,
    label: 'Abonos de clientes',
    sql: `
      SELECT count(*)::text AS total, coalesce(sum(t.amount), 0) AS amount,
             min((t.created_at AT TIME ZONE $4)::date)::text AS oldest,
             max((t.created_at AT TIME ZONE $4)::date)::text AS newest
        FROM customer_credit_transactions t
        JOIN customer_credit_accounts a ON a.id = t.credit_account_id
        JOIN customers c                ON c.id = a.customer_id
       WHERE c.store_id = $1
         AND t.transaction_type = 'PAYMENT'
         AND (t.created_at AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
         AND ${unposted('t', 'CREDIT_PAYMENT', 'c.store_id')}`,
  },
  {
    type: 'CASH_MOVEMENT',
    needsTimezone: true,
    label: 'Movimientos de gaveta',
    sql: `
      SELECT count(*)::text AS total, coalesce(sum(abs(cm.amount)), 0) AS amount,
             min((cm.created_at AT TIME ZONE $4)::date)::text AS oldest,
             max((cm.created_at AT TIME ZONE $4)::date)::text AS newest
        FROM cash_movements cm
        JOIN cash_register_sessions se ON se.id = cm.cash_session_id
        JOIN cash_registers cr         ON cr.id = se.cash_register_id
        JOIN store_branches b          ON b.id = cr.store_branch_id
       WHERE b.store_id = $1
         AND cm.movement_type IN ('DEPOSIT', 'WITHDRAWAL', 'ADJUSTMENT')
         AND cm.sale_payment_id IS NULL
         AND cm.sale_return_payment_id IS NULL
         AND cm.credit_transaction_id IS NULL
         AND cm.expense_payment_id IS NULL
         AND (cm.created_at AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
         AND ${unposted('cm', 'CASH_MOVEMENT', 'b.store_id')}`,
  },
  {
    type: 'CASH_SESSION',
    needsTimezone: true,
    label: 'Diferencias de arqueo',
    sql: `
      SELECT count(*)::text AS total,
             coalesce(sum(abs(se.difference_amount)), 0) AS amount,
             min((se.closed_at AT TIME ZONE $4)::date)::text AS oldest,
             max((se.closed_at AT TIME ZONE $4)::date)::text AS newest
        FROM cash_register_sessions se
        JOIN cash_registers cr ON cr.id = se.cash_register_id
        JOIN store_branches b  ON b.id = cr.store_branch_id
       WHERE b.store_id = $1
         AND se.status = 'CLOSED'
         AND se.closed_at IS NOT NULL
         AND se.difference_amount <> 0
         AND (se.closed_at AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
         AND ${unposted('se', 'CASH_SESSION', 'b.store_id')}`,
  },
  {
    type: 'INVENTORY_ADJUSTMENT',
    needsTimezone: true,
    label: 'Ajustes de inventario',
    sql: `
      SELECT count(*)::text AS total,
             coalesce(sum(abs(neto.monto)), 0) AS amount,
             min((coalesce(a.posted_at, a.created_at) AT TIME ZONE $4)::date)::text AS oldest,
             max((coalesce(a.posted_at, a.created_at) AT TIME ZONE $4)::date)::text AS newest
        FROM inventory_adjustments a
        LEFT JOIN LATERAL (
          SELECT sum(i.difference_quantity * coalesce(i.unit_cost, 0)) AS monto
            FROM inventory_adjustment_items i WHERE i.adjustment_id = a.id
        ) neto ON true
       WHERE a.store_id = $1
         AND a.status = 'POSTED'
         AND coalesce(neto.monto, 0) <> 0
         AND (coalesce(a.posted_at, a.created_at) AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
         AND ${unposted('a', 'INVENTORY_ADJUSTMENT', 'a.store_id')}`,
  },
];
