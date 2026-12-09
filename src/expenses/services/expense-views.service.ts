import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { ExpenseStatus, VatCreditStatus } from '../../utils/enums';
import {
  ExpenseDateField,
  ExpenseGrouping,
  ExpenseOrder,
  FetchExpensesViewArgs,
  FetchExpenseSummaryArgs,
} from '../dto/fetch-expense-views.args';
import {
  ExpenseCategoryRow,
  ExpenseDetail,
  ExpenseGroupRow,
  ExpenseLineRow,
  ExpensePaymentRow,
  ExpenseRow,
  ExpenseSummary,
  ExpensesView,
} from '../models/expense-views';

type Row = Record<string, string | null>;

const paginate = <T>(page: number, take: number, data: T[], total: number) => {
  const lastPage = Math.ceil(total / take) || 1;
  return {
    data,
    total,
    currentPage: page,
    prevPage: page - 1 < 1 ? null : page - 1,
    nextPage: page + 1 > lastPage ? null : page + 1,
    lastPage,
  };
};

const num = (value: string | null): number => Number(value ?? 0);
const maybeNum = (value: string | null): number | null =>
  value === null ? null : Number(value);
const date = (value: string | null): Date | null =>
  value ? new Date(value) : null;

/**
 * Lo que puede hacerse con un gasto en cada estado.
 *
 * Vive aquí y viaja a la pantalla porque es la misma decisión que toma la
 * mutación: con la regla duplicada en el navegador, un día ofrece un botón que
 * el servidor rechaza.
 */
const actionsFor = (
  status: ExpenseStatus,
  outstanding: number,
  paidTotal: number,
): string[] => {
  if (status === ExpenseStatus.CANCELLED) return [];
  if (status === ExpenseStatus.DRAFT) return ['EDIT', 'APPROVE', 'CANCEL'];
  const actions: string[] = [];
  if (outstanding > 0) actions.push('PAY');
  // Cancelar deja de ofrecerse en cuanto hay plata entregada: cancelarlo
  // entonces dejaría el pago sin documento que lo explique.
  if (paidTotal <= 0) actions.push('CANCEL');
  return actions;
};

/**
 * Las pantallas de gastos.
 *
 * SQL plano, como en el resto de los módulos: cada fila cruza el gasto con su
 * sucursal, su proveedor, su empleado, sus líneas y sus pagos. Con relaciones
 * serían cinco viajes por fila.
 *
 * **Un solo `where` para la lista y para los totales.** Es la única forma de
 * que "gasté 42 000" y las filas de abajo cuenten lo mismo; dos consultas con
 * condiciones parecidas divergen en el primer cambio.
 */
@Injectable()
export class ExpenseViewsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ─── La lista ─────────────────────────────────────────────────────────────

  async findAll(
    scope: TenantScope,
    args: FetchExpensesViewArgs,
  ): Promise<ExpensesView> {
    const { page, take } = args;
    const skip = (page - 1) * take;
    const { fromClause, where, params } = this.buildQuery(scope, args);

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT ${this.rowColumns()}
      ${fromClause}
       WHERE ${where}
       ORDER BY ${this.orderBy(args.order)}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}
      `,
      [...params, take, skip],
    );

    const [totals]: Array<Record<string, string>> = await this.dataSource.query(
      `
      SELECT count(*) AS total,
             coalesce(sum(e.total), 0)              AS filtered_total,
             coalesce(sum(e.paid_total), 0)         AS filtered_paid,
             coalesce(sum(e.outstanding_amount), 0) AS filtered_outstanding,
             coalesce(sum(CASE WHEN e.due_date IS NOT NULL
                                AND e.due_date < CURRENT_DATE
                                AND e.outstanding_amount > 0
                               THEN e.outstanding_amount ELSE 0 END), 0)
               AS filtered_overdue,
             count(*) FILTER (WHERE e.status = 'DRAFT') AS pending_approval
      ${fromClause}
       WHERE ${where}
      `,
      params,
    );

    return {
      ...paginate(page, take, rows.map(this.toRow), Number(totals.total)),
      filteredTotal: Number(totals.filtered_total),
      filteredPaid: Number(totals.filtered_paid),
      filteredOutstanding: Number(totals.filtered_outstanding),
      filteredOverdue: Number(totals.filtered_overdue),
      pendingApprovalCount: Number(totals.pending_approval),
    };
  }

  // ─── La ficha ─────────────────────────────────────────────────────────────

  async findOne(scope: TenantScope, uuid: string): Promise<ExpenseDetail> {
    const [row]: Row[] = await this.dataSource.query(
      `
      SELECT ${this.rowColumns()}
      ${this.baseFrom()}
       WHERE e.uuid = $1 AND e.store_id = ANY($2::bigint[])
         AND e.deleted_at IS NULL
      `,
      [uuid, scope.effectiveStoreIds],
    );

    if (!row) throw new NotFoundException(`Gasto ${uuid} no encontrado`);

    const lines: Row[] = await this.dataSource.query(
      `
      SELECT c.uuid::text AS category_uuid, c.name AS category_name,
             i.description, i.quantity, i.unit_amount, i.tax_amount,
             i.subtotal, i.total,
             coalesce(
               (SELECT array_agg(t.uuid::text ORDER BY it.id)
                  FROM expense_item_taxes it
                  JOIN taxes t ON t.id = it.tax_id
                 WHERE it.expense_item_id = i.id),
               '{}'
             ) AS tax_uuids
        FROM expense_items i
        JOIN expenses e            ON e.id = i.expense_id
        JOIN expense_categories c  ON c.id = i.expense_category_id
       WHERE e.uuid = $1 AND e.store_id = ANY($2::bigint[])
       ORDER BY i.id
      `,
      [uuid, scope.effectiveStoreIds],
    );

    const payments: Row[] = await this.dataSource.query(
      `
      SELECT p.uuid::text AS uuid, p.paid_at, p.amount, p.reference,
             p.status::text AS status,
             m.name AS method_name,
             (p.cash_session_id IS NOT NULL) AS from_cash,
             NULLIF(btrim(concat_ws(' ', usr.firstname, usr.lastname)), '')
               AS user_name
        FROM expense_payments p
        JOIN expenses e               ON e.id = p.expense_id
        LEFT JOIN payment_methods m   ON m.id = p.payment_method_id
        LEFT JOIN users usr           ON usr.id = p.created_by
       WHERE e.uuid = $1 AND e.store_id = ANY($2::bigint[])
       ORDER BY p.paid_at NULLS LAST, p.id
      `,
      [uuid, scope.effectiveStoreIds],
    );

    const expense = this.toRow(row);

    return {
      expense,
      lines: lines.map((line: Row): ExpenseLineRow => ({
        categoryUuid: line.category_uuid as string,
        categoryName: line.category_name as string,
        description: line.description,
        quantity: num(line.quantity),
        unitAmount: num(line.unit_amount),
        taxAmount: num(line.tax_amount),
        taxUuids: (line.tax_uuids as unknown as string[]) ?? [],
        subtotal: num(line.subtotal),
        total: num(line.total),
      })),
      payments: payments.map((payment): ExpensePaymentRow => ({
        uuid: payment.uuid as string,
        paidAt: date(payment.paid_at),
        amount: num(payment.amount),
        methodName: payment.method_name,
        reference: payment.reference,
        status: payment.status as string,
        createdByName: payment.user_name,
        fromCashRegister: Boolean(payment.from_cash),
      })),
      allowedActions: actionsFor(
        expense.status as ExpenseStatus,
        expense.outstanding,
        expense.paidTotal,
      ),
    };
  }

  // ─── El resumen ───────────────────────────────────────────────────────────

  /**
   * Las cifras del gasto y su reparto.
   *
   * Trae **el mismo rango del periodo anterior** para comparar: un total suelto
   * no dice nada, y "42 000 en agosto" solo significa algo al lado de lo de
   * julio. El rango anterior tiene la misma longitud y termina justo antes.
   */
  async findSummary(
    scope: TenantScope,
    args: FetchExpenseSummaryArgs,
  ): Promise<ExpenseSummary> {
    const params = [
      scope.effectiveStoreIds,
      args.branchUuid ?? null,
      args.from ?? null,
      args.to ?? null,
    ];

    const fromClause = `
        FROM expenses e
        LEFT JOIN store_branches b ON b.id = e.store_branch_id`;

    const where = `
        e.store_id = ANY($1::bigint[])
    AND e.deleted_at IS NULL
    AND e.status <> 'CANCELLED'
    AND ($2::uuid IS NULL OR b.uuid = $2::uuid)
    AND ($3::date IS NULL OR e.expense_date >= $3::date)
    AND ($4::date IS NULL OR e.expense_date <= $4::date)`;

    const [totals]: Array<Record<string, string | null>> =
      await this.dataSource.query(
        `
      SELECT count(*) AS count,
             coalesce(sum(e.total), 0)              AS total,
             coalesce(sum(e.paid_total), 0)         AS paid,
             coalesce(sum(e.outstanding_amount), 0) AS outstanding,
             coalesce(sum(CASE WHEN e.due_date IS NOT NULL
                                AND e.due_date < CURRENT_DATE
                                AND e.outstanding_amount > 0
                               THEN e.outstanding_amount ELSE 0 END), 0)
               AS overdue,
             count(*) FILTER (WHERE e.status = 'DRAFT') AS pending_count,
             coalesce(sum(CASE WHEN e.status = 'DRAFT' THEN e.total ELSE 0 END), 0)
               AS pending_total,
             -- Lo que se le debe a los empleados: plata que pusieron de su
             -- bolsillo y que la tienda todavía no les devolvió.
             coalesce(sum(CASE WHEN e.employee_id IS NOT NULL
                               THEN e.outstanding_amount ELSE 0 END), 0)
               AS reimbursements,
             count(*) FILTER (
               WHERE NULLIF(btrim(e.vendor_reference), '') IS NULL
             ) AS without_receipt,
             avg(e.total) AS average
      ${fromClause}
       WHERE ${where}
      `,
        params,
      );

    // Lo que salió de la gaveta. Se lee de los pagos y no del gasto: un gasto
    // puede pagarse mitad en efectivo y mitad por transferencia.
    const [fromCash]: Array<{ amount: string }> = await this.dataSource.query(
      `
      SELECT coalesce(sum(p.amount), 0) AS amount
        FROM expense_payments p
        JOIN expenses e ON e.id = p.expense_id
        LEFT JOIN store_branches b ON b.id = e.store_branch_id
       WHERE ${where}
         AND p.status = 'COMPLETED'
         AND p.cash_session_id IS NOT NULL
      `,
      params,
    );

    // El periodo anterior, de la misma longitud, terminando justo antes.
    const [previous]: Array<{ total: string }> = await this.dataSource.query(
      `
      SELECT coalesce(sum(e.total), 0) AS total
      ${fromClause}
       WHERE e.store_id = ANY($1::bigint[])
         AND e.deleted_at IS NULL
         AND e.status <> 'CANCELLED'
         AND ($2::uuid IS NULL OR b.uuid = $2::uuid)
         AND $3::date IS NOT NULL AND $4::date IS NOT NULL
         AND e.expense_date >= ($3::date - ($4::date - $3::date + 1))
         AND e.expense_date <  $3::date
      `,
      params,
    );

    const total = Number(totals.total ?? 0);
    const previousTotal = Number(previous.total);

    return {
      total,
      paid: Number(totals.paid ?? 0),
      outstanding: Number(totals.outstanding ?? 0),
      overdue: Number(totals.overdue ?? 0),
      count: Number(totals.count ?? 0),
      pendingApprovalCount: Number(totals.pending_count ?? 0),
      pendingApprovalTotal: Number(totals.pending_total ?? 0),
      reimbursementsOwed: Number(totals.reimbursements ?? 0),
      withoutReceiptCount: Number(totals.without_receipt ?? 0),
      averageAmount:
        totals.average === null ? 0 : Number(Number(totals.average).toFixed(2)),
      previousTotal,
      // Sin nada antes no hay porcentaje: un "+100 %" contra cero no dice nada.
      change:
        previousTotal > 0
          ? Number((((total - previousTotal) / previousTotal) * 100).toFixed(1))
          : null,
      paidFromCashRegister: Number(fromCash.amount),
      groups: await this.findGroups(scope, args, total),
    };
  }

  /**
   * El reparto del gasto.
   *
   * Por categoría se agrupa sobre las **líneas**, no sobre el gasto: un recibo
   * que mezcla material y flete tiene que sumar en los dos rubros, y agrupar
   * por el gasto entero lo pondría todo en el primero.
   */
  private async findGroups(
    scope: TenantScope,
    args: FetchExpenseSummaryArgs,
    grandTotal: number,
  ): Promise<ExpenseGroupRow[]> {
    const params = [
      scope.effectiveStoreIds,
      args.branchUuid ?? null,
      args.from ?? null,
      args.to ?? null,
    ];

    const where = `
        e.store_id = ANY($1::bigint[])
    AND e.deleted_at IS NULL
    AND e.status <> 'CANCELLED'
    AND ($2::uuid IS NULL OR b.uuid = $2::uuid)
    AND ($3::date IS NULL OR e.expense_date >= $3::date)
    AND ($4::date IS NULL OR e.expense_date <= $4::date)`;

    const grouping = args.groupBy ?? ExpenseGrouping.CATEGORY;
    let query: string;

    if (grouping === ExpenseGrouping.CATEGORY) {
      query = `
        SELECT c.uuid::text AS uuid, c.name AS label,
               count(DISTINCT e.id) AS count,
               coalesce(sum(i.total), 0) AS total,
               -- Lo pendiente se reparte a prorrata de lo que pesa la línea:
               -- el pago es del gasto entero, no de una línea suya.
               coalesce(sum(
                 CASE WHEN e.total > 0
                      THEN e.outstanding_amount * (i.total / e.total)
                      ELSE 0 END
               ), 0) AS outstanding
          FROM expense_items i
          JOIN expenses e            ON e.id = i.expense_id
          JOIN expense_categories c  ON c.id = i.expense_category_id
          LEFT JOIN store_branches b ON b.id = e.store_branch_id
         WHERE ${where}
         GROUP BY c.uuid, c.name
         ORDER BY total DESC`;
    } else if (grouping === ExpenseGrouping.MONTH) {
      query = `
        SELECT NULL AS uuid,
               to_char(e.expense_date, 'YYYY-MM') AS label,
               count(*) AS count,
               coalesce(sum(e.total), 0) AS total,
               coalesce(sum(e.outstanding_amount), 0) AS outstanding
          FROM expenses e
          LEFT JOIN store_branches b ON b.id = e.store_branch_id
         WHERE ${where}
         GROUP BY label
         ORDER BY label DESC`;
    } else if (grouping === ExpenseGrouping.BRANCH) {
      query = `
        SELECT b.uuid::text AS uuid,
               coalesce(b.name, 'Toda la tienda') AS label,
               count(*) AS count,
               coalesce(sum(e.total), 0) AS total,
               coalesce(sum(e.outstanding_amount), 0) AS outstanding
          FROM expenses e
          LEFT JOIN store_branches b ON b.id = e.store_branch_id
         WHERE ${where}
         GROUP BY b.uuid, b.name
         ORDER BY total DESC`;
    } else if (grouping === ExpenseGrouping.SUPPLIER) {
      query = `
        SELECT sup.uuid::text AS uuid,
               coalesce(NULLIF(sup.business_name, ''),
                        NULLIF(btrim(concat_ws(' ', sup.firstname, sup.lastname)), ''),
                        'Sin proveedor') AS label,
               count(*) AS count,
               coalesce(sum(e.total), 0) AS total,
               coalesce(sum(e.outstanding_amount), 0) AS outstanding
          FROM expenses e
          LEFT JOIN store_branches b ON b.id = e.store_branch_id
          LEFT JOIN suppliers sup    ON sup.id = e.supplier_id
         WHERE ${where}
         GROUP BY sup.uuid, sup.business_name, sup.firstname, sup.lastname
         ORDER BY total DESC`;
    } else {
      query = `
        SELECT m.uuid::text AS uuid,
               coalesce(m.name, 'Efectivo') AS label,
               count(DISTINCT e.id) AS count,
               coalesce(sum(p.amount), 0) AS total,
               0 AS outstanding
          FROM expense_payments p
          JOIN expenses e            ON e.id = p.expense_id
          LEFT JOIN store_branches b ON b.id = e.store_branch_id
          LEFT JOIN payment_methods m ON m.id = p.payment_method_id
         WHERE ${where} AND p.status = 'COMPLETED'
         GROUP BY m.uuid, m.name
         ORDER BY total DESC`;
    }

    const rows: Array<Record<string, string | null>> =
      await this.dataSource.query(query, params);

    return rows.map((row): ExpenseGroupRow => {
      const value = Number(row.total ?? 0);
      return {
        uuid: row.uuid,
        label: row.label as string,
        count: Number(row.count ?? 0),
        total: value,
        outstanding: Number(Number(row.outstanding ?? 0).toFixed(2)),
        share:
          grandTotal > 0 ? Number(((value / grandTotal) * 100).toFixed(1)) : 0,
      };
    });
  }

  /** Las categorías, con lo que se lleva cada una. */
  async findCategories(
    scope: TenantScope,
    includeInactive: boolean,
  ): Promise<ExpenseCategoryRow[]> {
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT c.uuid::text AS uuid, c.name, c.code, c.description, c.is_active,
             coalesce(uso.count, 0)     AS expense_count,
             coalesce(uso.total, 0)     AS total,
             coalesce(uso.last_year, 0) AS last_year,
             uso.last_used
        FROM expense_categories c
        LEFT JOIN LATERAL (
          SELECT count(DISTINCT e.id) AS count,
                 sum(i.total)         AS total,
                 sum(CASE WHEN e.expense_date >= CURRENT_DATE - INTERVAL '1 year'
                          THEN i.total ELSE 0 END) AS last_year,
                 max(e.expense_date)  AS last_used
            FROM expense_items i
            JOIN expenses e ON e.id = i.expense_id
           WHERE i.expense_category_id = c.id
             AND e.deleted_at IS NULL AND e.status <> 'CANCELLED'
        ) uso ON TRUE
       WHERE c.store_id = ANY($1::bigint[])
         AND ($2::boolean IS TRUE OR c.is_active)
       ORDER BY total DESC, c.name
      `,
      [scope.effectiveStoreIds, includeInactive],
    );

    return rows.map((row) => ({
      uuid: row.uuid as string,
      name: row.name as string,
      code: row.code,
      description: row.description,
      isActive: Boolean(row.is_active),
      expenseCount: num(row.expense_count),
      total: num(row.total),
      lastYear: num(row.last_year),
      lastUsedAt: date(row.last_used),
    }));
  }

  // ─── Piezas compartidas ───────────────────────────────────────────────────

  private baseFrom(): string {
    return `
        FROM expenses e
        LEFT JOIN store_branches b ON b.id = e.store_branch_id
        LEFT JOIN suppliers sup    ON sup.id = e.supplier_id
        LEFT JOIN employees emp    ON emp.id = e.employee_id
        LEFT JOIN users crt        ON crt.id = e.created_by
        LEFT JOIN users apr        ON apr.id = e.approved_by
        LEFT JOIN ir_withholdings irw ON irw.expense_id = e.id
                                     AND irw.status = 'ACTIVE'
        LEFT JOIN LATERAL (
          SELECT count(*) AS line_count,
                 -- Las categorías se resumen en una cadena para que la fila se
                 -- lea sin abrir el gasto. Con más de dos se corta: la lista
                 -- entera rompería la columna.
                 string_agg(DISTINCT c.name, ', ') AS categories
            FROM expense_items i
            JOIN expense_categories c ON c.id = i.expense_category_id
           WHERE i.expense_id = e.id
        ) items ON TRUE
        LEFT JOIN LATERAL (
          SELECT string_agg(DISTINCT coalesce(m.name, 'Efectivo'), ', ')
                   AS methods
            FROM expense_payments p
            LEFT JOIN payment_methods m ON m.id = p.payment_method_id
           WHERE p.expense_id = e.id AND p.status = 'COMPLETED'
        ) pays ON TRUE`;
  }

  private rowColumns(): string {
    return `
             e.uuid::text AS uuid, e.expense_number, e.status::text AS status,
             e.expense_date, e.due_date,
             b.name AS branch_name,
             sup.uuid::text AS supplier_uuid,
             coalesce(NULLIF(sup.business_name, ''),
                      NULLIF(btrim(concat_ws(' ', sup.firstname, sup.lastname)), ''))
               AS supplier_name,
             NULLIF(btrim(concat_ws(' ', emp.firstname, emp.lastname)), '')
               AS employee_name,
             e.vendor_reference, e.description,
             coalesce(e.vendor_document_date, e.expense_date) AS vendor_document_date,
             e.vendor_tax_id, e.vendor_name, e.tax_adjustment,
             e.vat_credit_status::text AS vat_credit_status,
             items.categories, items.line_count,
             e.subtotal, e.tax_total, e.total, e.paid_total, e.withheld_amount,
             irw.uuid::text AS ir_uuid, irw.withholding_number AS ir_number,
             irw.code AS ir_code, irw.rate AS ir_rate,
             irw.base_amount AS ir_base_amount, irw.amount AS ir_amount,
             irw.withheld_on::text AS ir_withheld_on,
             e.outstanding_amount AS outstanding,
             CASE WHEN e.due_date IS NOT NULL AND e.outstanding_amount > 0
                  THEN (CURRENT_DATE - e.due_date) END AS days_overdue,
             NULLIF(btrim(concat_ws(' ', crt.firstname, crt.lastname)), '')
               AS created_by_name,
             NULLIF(btrim(concat_ws(' ', apr.firstname, apr.lastname)), '')
               AS approved_by_name,
             e.approved_at, e.created_at,
             pays.methods AS payment_methods,
             (NULLIF(btrim(e.vendor_reference), '') IS NULL) AS without_receipt`;
  }

  private toRow = (row: Row): ExpenseRow => ({
    uuid: row.uuid as string,
    expenseNumber: row.expense_number as string,
    status: row.status as string,
    expenseDate: new Date(row.expense_date as string),
    dueDate: date(row.due_date),
    branchName: row.branch_name,
    supplierUuid: row.supplier_uuid,
    supplierName: row.supplier_name,
    employeeName: row.employee_name,
    vendorReference: row.vendor_reference,
    vendorDocumentDate: new Date(row.vendor_document_date as string),
    vendorTaxId: row.vendor_tax_id,
    vendorName: row.vendor_name,
    description: row.description,
    categories: row.categories,
    lineCount: num(row.line_count),
    subtotal: num(row.subtotal),
    taxTotal: num(row.tax_total),
    taxAdjustment: num(row.tax_adjustment),
    vatCreditStatus: row.vat_credit_status as VatCreditStatus,
    total: num(row.total),
    paidTotal: num(row.paid_total),
    withheldAmount: num(row.withheld_amount),
    irWithholding: row.ir_uuid
      ? {
          uuid: row.ir_uuid,
          number: row.ir_number as string,
          code: row.ir_code as string,
          rate: Number(row.ir_rate),
          baseAmount: Number(row.ir_base_amount),
          amount: Number(row.ir_amount),
          withheldOn: row.ir_withheld_on as string,
        }
      : null,
    outstanding: num(row.outstanding),
    daysOverdue: maybeNum(row.days_overdue),
    createdByName: row.created_by_name,
    approvedByName: row.approved_by_name,
    approvedAt: date(row.approved_at),
    createdAt: new Date(row.created_at as string),
    paymentMethods: row.payment_methods,
    withoutReceipt: Boolean(row.without_receipt),
  });

  /**
   * Arma el `where` con todos los filtros.
   *
   * Cada uno se anula solo cuando su parámetro va nulo. Es más SQL que
   * construir la cadena a trozos, pero el plan se reutiliza entre llamadas y
   * —lo que importa más— no hay ninguna rama donde un filtro se cuele sin
   * comprobar el alcance de la tienda.
   */
  private buildQuery(
    scope: TenantScope,
    args: FetchExpensesViewArgs,
  ): { fromClause: string; where: string; params: unknown[] } {
    const dateColumn =
      args.dateField === ExpenseDateField.DUE
        ? 'e.due_date'
        : args.dateField === ExpenseDateField.CREATED
          ? 'e.created_at::date'
          : 'e.expense_date';

    const where = `
        e.store_id = ANY($1::bigint[])
    AND e.deleted_at IS NULL
    AND ($2::text IS NULL
         OR e.expense_number   ILIKE '%' || $2 || '%'
         OR e.vendor_reference ILIKE '%' || $2 || '%'
         OR e.description      ILIKE '%' || $2 || '%'
         OR sup.business_name  ILIKE '%' || $2 || '%'
         OR sup.firstname      ILIKE '%' || $2 || '%'
         OR sup.lastname       ILIKE '%' || $2 || '%'
         OR emp.firstname      ILIKE '%' || $2 || '%'
         OR emp.lastname       ILIKE '%' || $2 || '%'
         OR items.categories   ILIKE '%' || $2 || '%')
    AND ($3::text[] IS NULL OR e.status::text = ANY($3::text[]))
    AND ($4::uuid[] IS NULL OR EXISTS (
          SELECT 1 FROM expense_items i
            JOIN expense_categories c ON c.id = i.expense_category_id
           WHERE i.expense_id = e.id AND c.uuid = ANY($4::uuid[])))
    AND ($5::uuid IS NULL OR b.uuid = $5::uuid)
    AND ($6::uuid IS NULL OR sup.uuid = $6::uuid)
    AND ($7::uuid IS NULL OR emp.uuid = $7::uuid)
    AND ($8::uuid IS NULL OR EXISTS (
          SELECT 1 FROM expense_payments p
            JOIN payment_methods m ON m.id = p.payment_method_id
           WHERE p.expense_id = e.id AND m.uuid = $8::uuid
             AND p.status = 'COMPLETED'))
    AND ($9::uuid IS NULL OR crt.uuid = $9::uuid)
    AND ($10::date IS NULL OR ${dateColumn} >= $10::date)
    AND ($11::date IS NULL OR ${dateColumn} <= $11::date)
    AND ($12::numeric IS NULL OR e.total >= $12::numeric)
    AND ($13::numeric IS NULL OR e.total <= $13::numeric)
    AND ($14::boolean IS NOT TRUE
         OR (e.outstanding_amount > 0 AND e.status <> 'CANCELLED'))
    AND ($15::boolean IS NOT TRUE
         OR (e.outstanding_amount > 0 AND e.due_date IS NOT NULL
             AND e.due_date < CURRENT_DATE AND e.status <> 'CANCELLED'))
    AND ($16::boolean IS NOT TRUE OR e.status = 'DRAFT')
    AND ($17::boolean IS NOT TRUE OR e.due_date IS NULL)
    AND ($18::boolean IS NOT TRUE
         OR (e.employee_id IS NOT NULL AND e.outstanding_amount > 0))
    AND ($19::boolean IS NOT TRUE
         OR NULLIF(btrim(e.vendor_reference), '') IS NULL)`;

    const params: unknown[] = [
      scope.effectiveStoreIds,
      args.search?.trim() || null,
      args.statuses && args.statuses.length > 0
        ? args.statuses.map((status) => status.toUpperCase())
        : null,
      args.categoryUuids && args.categoryUuids.length > 0
        ? args.categoryUuids
        : null,
      args.branchUuid ?? null,
      args.supplierUuid ?? null,
      args.employeeUuid ?? null,
      args.paymentMethodUuid ?? null,
      args.createdByUuid ?? null,
      args.from ?? null,
      args.to ?? null,
      args.minimumAmount ?? null,
      args.maximumAmount ?? null,
      args.unpaidOnly ?? null,
      args.overdueOnly ?? null,
      args.pendingApprovalOnly ?? null,
      args.undatedOnly ?? null,
      args.reimbursementsOnly ?? null,
      args.withoutReceiptOnly ?? null,
    ];

    return { fromClause: this.baseFrom(), where, params };
  }

  private orderBy(order: ExpenseOrder | undefined): string {
    switch (order) {
      case ExpenseOrder.DUE:
        // Lo vencido primero y lo sin fecha al final: un gasto sin fecha de
        // pago no es urgente, es que nadie le puso fecha.
        return 'e.due_date ASC NULLS LAST, e.expense_date DESC';
      case ExpenseOrder.AMOUNT:
        return 'e.total DESC, e.expense_date DESC';
      case ExpenseOrder.CATEGORY:
        return 'items.categories NULLS LAST, e.expense_date DESC';
      default:
        return 'e.expense_date DESC, e.id DESC';
    }
  }
}
