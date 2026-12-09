import type { EntityManager } from 'typeorm';

/**
 * Recalcula lo pagado, lo pendiente y el estado de un gasto desde sus pagos y
 * lo retenido. Devuelve lo que queda por pagar.
 *
 * Lo pendiente es `total − pagado − retenido`, y el gasto queda `PAID` cuando
 * `pagado + retenido >= total`: la retención IR baja lo que se le paga al
 * proveedor, no lo que cuesta el gasto. Vive aparte para que el ciclo del gasto
 * y la anulación de una retención usen exactamente la misma cuenta.
 */
export const refreshExpensePaymentTotals = async (
  manager: Pick<EntityManager, 'query'>,
  expenseId: number,
): Promise<number> => {
  await manager.query(
    `UPDATE expenses e
        SET paid_total = coalesce(pagado.total, 0),
            outstanding_amount = greatest(
              0, e.total - coalesce(pagado.total, 0) - e.withheld_amount),
            status = CASE
              WHEN e.status = 'CANCELLED' THEN e.status
              WHEN coalesce(pagado.total, 0) + e.withheld_amount >= e.total
                THEN 'PAID'::expense_status
              WHEN coalesce(pagado.total, 0) + e.withheld_amount > 0
                THEN 'PARTIALLY_PAID'::expense_status
              WHEN e.approved_at IS NOT NULL THEN 'APPROVED'::expense_status
              ELSE 'DRAFT'::expense_status
            END,
            updated_at = CURRENT_TIMESTAMP
       FROM (
         SELECT sum(amount) AS total FROM expense_payments
          WHERE expense_id = $1 AND status = 'COMPLETED'
       ) pagado
      WHERE e.id = $1`,
    [expenseId],
  );

  const [row] = await manager.query<Array<{ outstanding: string }>>(
    `SELECT outstanding_amount AS outstanding FROM expenses WHERE id = $1`,
    [expenseId],
  );
  return Number(row.outstanding);
};
