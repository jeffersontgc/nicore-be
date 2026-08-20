import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import {
  CommissionOrder,
  FetchCommissionEntriesViewArgs,
  FetchCommissionSummaryArgs,
} from '../dto/fetch-commission-views.args';
import {
  CommissionEntriesView,
  CommissionEntryRow,
  CommissionOverview,
  CommissionPlanRow,
  CommissionRuleRow,
  CommissionSummaryRow,
  PlanAssignmentRow,
  SettlementRow,
} from '../models/commission-views';

type Row = Record<string, string | null>;

const num = (value: string | null): number => Number(value ?? 0);
const money = (value: number): number => Math.round(value * 100) / 100;
const date = (value: string | null): Date | null =>
  value ? new Date(value) : null;

/**
 * Las pantallas de comisiones.
 *
 * **La atribución de una venta se define en un solo sitio.** El motor y estas
 * consultas tienen que estar de acuerdo en quién vendió qué; si el motor mirara
 * `sale_sellers` con respaldo en `employee_users` y la pantalla solo lo primero,
 * la lista diría "sin comisiones" mientras el motor las estaría calculando. La
 * definición está en el CTE `atribucion`, que es literalmente el mismo de
 * `CommissionEngineService`.
 */
@Injectable()
export class CommissionViewsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Quién vendió qué, y cuánto de eso está cobrado.
   *
   * Es un fragmento de SQL y no una vista de la base porque necesita el
   * parámetro de zona horaria; y está aquí y no repetido en cada consulta porque
   * es la definición de la que depende todo el módulo.
   *
   * Parámetros: `$1` tienda, `$2` zona, `$3` desde, `$4` hasta.
   */
  private readonly attribution = `
    atribucion AS (
      SELECT s.id AS sale_id, ss.employee_id,
             coalesce(ss.allocation_percentage, 100) AS pct
        FROM sales s
        JOIN sale_sellers ss ON ss.sale_id = s.id
       WHERE s.store_id = $1
      UNION ALL
      SELECT s.id, eu.employee_id, 100
        FROM sales s
        JOIN employee_users eu ON eu.user_id = s.created_by
       WHERE s.store_id = $1
         AND NOT EXISTS (SELECT 1 FROM sale_sellers x WHERE x.sale_id = s.id)
    ),
    abierto AS (
      SELECT t.sale_id,
             greatest(0, least(t.amount,
               acc.current_balance - coalesce((
                 SELECT sum(n.amount) FROM customer_credit_transactions n
                  WHERE n.credit_account_id = t.credit_account_id
                    AND n.transaction_type = 'CHARGE'
                    AND (n.created_at, n.id) > (t.created_at, t.id)
               ), 0))) AS pendiente
        FROM customer_credit_transactions t
        JOIN customer_credit_accounts acc ON acc.id = t.credit_account_id
       WHERE t.transaction_type = 'CHARGE' AND t.sale_id IS NOT NULL
    ),
    ventas AS (
      SELECT s.id AS sale_id, a.employee_id,
             (s.subtotal - coalesce(dev.monto, 0))
               * coalesce(a.pct, 100) / 100 AS base,
             CASE WHEN s.total <= 0 THEN 0
                  ELSE least(1, greatest(0,
                    (s.paid_total + (s.credit_amount - coalesce(ab.pendiente, 0)))
                      / s.total)) END AS cobrado
        FROM sales s
        JOIN atribucion a ON a.sale_id = s.id
        LEFT JOIN abierto ab ON ab.sale_id = s.id
        LEFT JOIN LATERAL (
          SELECT sum(r.subtotal) AS monto FROM sale_returns r
           WHERE r.sale_id = s.id AND r.status = 'COMPLETED'
        ) dev ON true
       WHERE s.store_id = $1
         AND s.status NOT IN ('DRAFT', 'CANCELLED')
         AND (coalesce(s.completed_at, s.created_at) AT TIME ZONE $2)::date
               BETWEEN $3::date AND $4::date
    )`;

  // ─── El resumen ───────────────────────────────────────────────────────────

  async overview(
    scope: TenantScope,
    args: FetchCommissionSummaryArgs,
  ): Promise<CommissionOverview> {
    const store = await this.storeInfo(scope, args.storeUuid);

    const rows: Row[] = await this.dataSource.query(
      `
      WITH ${this.attribution},
      -- Lo devengado del rango, por persona y por etapa.
      devengado AS (
        SELECT ce.employee_id,
               sum(ce.commission_amount)
                 FILTER (WHERE ce.status = 'PENDING')  AS pendiente,
               sum(ce.commission_amount)
                 FILTER (WHERE ce.status = 'APPROVED') AS aprobado,
               sum(ce.commission_amount)
                 FILTER (WHERE ce.status = 'PAID')     AS pagado,
               sum(-ce.commission_amount)
                 FILTER (WHERE ce.commission_amount < 0
                           AND ce.status <> 'CANCELLED') AS ajustes,
               count(*) FILTER (WHERE ce.status <> 'CANCELLED') AS asientos,
               count(DISTINCT ce.sale_id)
                 FILTER (WHERE ce.status <> 'CANCELLED') AS ventas
          FROM commission_entries ce
         WHERE ce.store_id = $1
           AND (ce.calculated_at AT TIME ZONE $2)::date
                 BETWEEN $3::date AND $4::date
         GROUP BY ce.employee_id
      ),
      -- La base cobrada del rango, y cuántas ventas no tienen plan vigente.
      operacion AS (
        SELECT v.employee_id,
               sum(v.base * v.cobrado) AS base_cobrada,
               count(*) AS ventas,
               count(*) FILTER (WHERE NOT EXISTS (
                 SELECT 1 FROM employee_commission_plans ecp
                  WHERE ecp.employee_id = v.employee_id
                    AND ecp.is_active = true
                    AND ecp.valid_from <= $4::date
                    AND (ecp.valid_to IS NULL OR ecp.valid_to >= $3::date)
               )) AS sin_plan
          FROM ventas v
         GROUP BY v.employee_id
      )
      SELECT e.uuid::text AS uuid,
             btrim(e.firstname || ' ' || e.lastname) AS name,
             e.employee_code,
             plan.name AS plan_name, plan.uuid::text AS plan_uuid,
             coalesce(d.pendiente, 0) AS pendiente,
             coalesce(d.aprobado, 0)  AS aprobado,
             coalesce(d.pagado, 0)    AS pagado,
             coalesce(d.ajustes, 0)   AS ajustes,
             coalesce(d.asientos, 0)::text AS asientos,
             coalesce(d.ventas, 0)::text   AS ventas_comisionadas,
             coalesce(o.base_cobrada, 0)   AS base_cobrada,
             coalesce(o.ventas, 0)::text   AS ventas_totales,
             coalesce(o.sin_plan, 0)::text AS sin_plan
        FROM employees e
        LEFT JOIN devengado d ON d.employee_id = e.id
        LEFT JOIN operacion o ON o.employee_id = e.id
        LEFT JOIN LATERAL (
          SELECT p.name, p.uuid
            FROM employee_commission_plans ecp
            JOIN commission_plans p ON p.id = ecp.commission_plan_id
           WHERE ecp.employee_id = e.id AND ecp.is_active = true
             AND ecp.valid_from <= CURRENT_DATE
             AND (ecp.valid_to IS NULL OR ecp.valid_to >= CURRENT_DATE)
           ORDER BY ecp.valid_from DESC LIMIT 1
        ) plan ON true
       WHERE e.store_id = $1 AND e.deleted_at IS NULL
         AND ($5::boolean = true
              OR d.employee_id IS NOT NULL
              OR o.employee_id IS NOT NULL
              OR plan.uuid IS NOT NULL)
       ORDER BY coalesce(d.pendiente, 0) + coalesce(d.aprobado, 0) DESC,
                e.lastname, e.firstname
      `,
      [
        store.id,
        store.timezone,
        args.from,
        args.to,
        args.includeInactive ?? false,
      ],
    );

    const mapped = rows.map((row): CommissionSummaryRow => {
      const pending = money(num(row.pendiente));
      const approved = money(num(row.aprobado));
      const base = money(num(row.base_cobrada));
      const unassigned = Number(row.sin_plan);

      return {
        employeeUuid: row.uuid as string,
        employeeName: row.name as string,
        employeeCode: row.employee_code,
        planName: row.plan_name,
        planUuid: row.plan_uuid,
        pending,
        approved,
        paid: money(num(row.pagado)),
        clawbacks: money(num(row.ajustes)),
        owed: money(pending + approved),
        entryCount: Number(row.asientos),
        saleCount: Number(row.ventas_comisionadas),
        collectedBase: base,
        // La tasa efectiva dice si el plan es razonable: un 18 % sobre lo
        // cobrado es una señal de que alguna regla se está aplicando de más.
        effectiveRate:
          base === 0
            ? null
            : money(
                ((pending + approved + money(num(row.pagado))) / base) * 100,
              ),
        sellsWithoutPlan: unassigned > 0,
        unassignedSaleCount: unassigned,
      };
    });

    // Lo que falta devengar: ventas cobradas con plan vigente y sin comisión.
    const [pendingWork]: Row[] = await this.dataSource.query(
      `
      WITH ${this.attribution}
      SELECT count(*)::text AS total,
             coalesce(sum(v.base * v.cobrado), 0) AS cobrado
        FROM ventas v
       WHERE v.cobrado > 0
         AND EXISTS (
           SELECT 1 FROM employee_commission_plans ecp
            WHERE ecp.employee_id = v.employee_id AND ecp.is_active = true
              AND ecp.valid_from <= $4::date
              AND (ecp.valid_to IS NULL OR ecp.valid_to >= $3::date)
         )
         AND NOT EXISTS (
           SELECT 1 FROM commission_entries ce
            WHERE ce.sale_id = v.sale_id
              AND ce.employee_id = v.employee_id
              AND ce.status <> 'CANCELLED'
         )
      `,
      [store.id, store.timezone, args.from, args.to],
    );

    const [counts]: Row[] = await this.dataSource.query(
      `SELECT (SELECT count(*) FROM commission_plans
                WHERE store_id = $1 AND is_active = true)::text AS planes,
              (SELECT count(DISTINCT ecp.employee_id)
                 FROM employee_commission_plans ecp
                 JOIN employees e ON e.id = ecp.employee_id
                WHERE e.store_id = $1 AND ecp.is_active = true)::text
                AS con_plan`,
      [store.id],
    );

    return {
      from: new Date(args.from),
      to: new Date(args.to),
      pending: money(mapped.reduce((sum, row) => sum + row.pending, 0)),
      approved: money(mapped.reduce((sum, row) => sum + row.approved, 0)),
      paid: money(mapped.reduce((sum, row) => sum + row.paid, 0)),
      clawbacks: money(mapped.reduce((sum, row) => sum + row.clawbacks, 0)),
      owed: money(mapped.reduce((sum, row) => sum + row.owed, 0)),
      employeeCount: Number(counts.con_plan),
      planCount: Number(counts.planes),
      unaccruedSaleCount: Number(pendingWork.total),
      unaccruedCollected: money(num(pendingWork.cobrado)),
      sellersWithoutPlan: mapped.filter((row) => row.sellsWithoutPlan).length,
      rows: mapped,
    };
  }

  // ─── El listado ───────────────────────────────────────────────────────────

  async entries(
    scope: TenantScope,
    args: FetchCommissionEntriesViewArgs,
  ): Promise<CommissionEntriesView> {
    const store = await this.storeInfo(scope, args.storeUuid);
    const skip = (args.page - 1) * args.take;

    const params: unknown[] = [
      store.id,
      args.employeeUuid ?? null,
      args.statuses && args.statuses.length > 0 ? args.statuses : null,
      args.ruleTypes && args.ruleTypes.length > 0 ? args.ruleTypes : null,
      args.planUuid ?? null,
      args.from ?? null,
      args.to ?? null,
      args.minimumAmount ?? null,
      args.maximumAmount ?? null,
      args.clawbacksOnly ?? null,
      args.bonusesOnly ?? null,
      args.settledOnly ?? null,
      args.search?.trim() || null,
      store.timezone,
    ];

    const fromClause = `
      FROM commission_entries ce
      JOIN employees e              ON e.id = ce.employee_id
      LEFT JOIN sales s             ON s.id = ce.sale_id
      LEFT JOIN commission_rules r  ON r.id = ce.commission_rule_id
      LEFT JOIN commission_plans p  ON p.id = r.commission_plan_id
      LEFT JOIN commission_settlements st ON st.id = ce.settlement_id`;

    const where = `
        ce.store_id = $1
    AND ($2::uuid IS NULL OR e.uuid = $2::uuid)
    AND ($3::text[] IS NULL OR ce.status::text = ANY($3::text[]))
    AND ($4::text[] IS NULL OR r.rule_type::text = ANY($4::text[]))
    AND ($5::uuid IS NULL OR p.uuid = $5::uuid)
    AND ($6::date IS NULL
         OR (ce.calculated_at AT TIME ZONE $14)::date >= $6::date)
    AND ($7::date IS NULL
         OR (ce.calculated_at AT TIME ZONE $14)::date <= $7::date)
    AND ($8::numeric IS NULL OR abs(ce.commission_amount) >= $8::numeric)
    AND ($9::numeric IS NULL OR abs(ce.commission_amount) <= $9::numeric)
    AND ($10::boolean IS NULL OR $10 = false OR ce.commission_amount < 0)
    AND ($11::boolean IS NULL OR $11 = false OR ce.sale_id IS NULL)
    AND ($12::boolean IS NULL OR $12 = false OR ce.settlement_id IS NOT NULL)
    AND ($13::text IS NULL OR s.sale_number ILIKE '%' || $13 || '%'
                           OR ce.notes ILIKE '%' || $13 || '%'
                           OR btrim(e.firstname || ' ' || e.lastname)
                                ILIKE '%' || $13 || '%')`;

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT ce.uuid::text AS uuid, e.uuid::text AS employee_uuid,
             btrim(e.firstname || ' ' || e.lastname) AS employee_name,
             s.uuid::text AS sale_uuid, s.sale_number,
             (coalesce(s.completed_at, s.created_at) AT TIME ZONE $14)::date::text
               AS sale_date,
             s.total AS sale_total,
             CASE WHEN s.total > 0
                  THEN least(1, (s.paid_total + s.credit_amount
                                 - coalesce(ab.pendiente, 0)) / s.total) END
               AS cobrado,
             r.rule_type::text AS rule_type, p.name AS plan_name,
             ce.base_amount, ce.rate, ce.commission_amount, ce.status,
             ce.calculated_at, ce.paid_at,
             ce.period_start::text AS period_start,
             ce.period_end::text AS period_end,
             ce.notes, ce.reversal_reason,
             st.settlement_number, st.uuid::text AS settlement_uuid
      ${fromClause}
      LEFT JOIN LATERAL (
        SELECT greatest(0, least(t.amount,
                 acc.current_balance - coalesce((
                   SELECT sum(n.amount) FROM customer_credit_transactions n
                    WHERE n.credit_account_id = t.credit_account_id
                      AND n.transaction_type = 'CHARGE'
                      AND (n.created_at, n.id) > (t.created_at, t.id)
                 ), 0))) AS pendiente
          FROM customer_credit_transactions t
          JOIN customer_credit_accounts acc ON acc.id = t.credit_account_id
         WHERE t.transaction_type = 'CHARGE' AND t.sale_id = s.id
         LIMIT 1
      ) ab ON true
       WHERE ${where}
       ORDER BY ${this.orderBy(args.order)}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}
      `,
      [...params, args.take, skip],
    );

    const [totals]: Row[] = await this.dataSource.query(
      `
      SELECT count(*)::text AS total,
             coalesce(sum(ce.commission_amount), 0) AS neto,
             coalesce(sum(ce.commission_amount)
               FILTER (WHERE ce.commission_amount > 0), 0) AS ganado,
             coalesce(sum(-ce.commission_amount)
               FILTER (WHERE ce.commission_amount < 0), 0) AS ajustes
      ${fromClause}
       WHERE ${where}
      `,
      params,
    );

    const total = Number(totals.total);
    return {
      data: rows.map((row): CommissionEntryRow => {
        const amount = money(num(row.commission_amount));
        const status = row.status as string;

        return {
          uuid: row.uuid as string,
          employeeUuid: row.employee_uuid as string,
          employeeName: row.employee_name as string,
          saleUuid: row.sale_uuid,
          saleNumber: row.sale_number,
          saleDate: date(row.sale_date),
          saleTotal:
            row.sale_total === null ? null : money(num(row.sale_total)),
          collectedRatio:
            row.cobrado === null ? null : money(num(row.cobrado) * 100),
          ruleType: row.rule_type,
          planName: row.plan_name,
          baseAmount: money(num(row.base_amount)),
          rate: row.rate === null ? null : money(num(row.rate)),
          commissionAmount: amount,
          isClawback: amount < 0,
          isBonus: row.sale_uuid === null,
          status,
          calculatedAt: new Date(row.calculated_at as string),
          paidAt: date(row.paid_at),
          periodStart: date(row.period_start),
          periodEnd: date(row.period_end),
          notes: row.notes,
          reversalReason: row.reversal_reason,
          settlementNumber: row.settlement_number,
          settlementUuid: row.settlement_uuid,
          // Cancelar solo mientras no esté liquidado: después la plata ya se
          // comprometió en un documento.
          allowedActions:
            (status === 'PENDING' || status === 'APPROVED') &&
            row.settlement_uuid === null
              ? ['CANCEL']
              : [],
        };
      }),
      total,
      currentPage: args.page,
      lastPage: Math.ceil(total / args.take) || 1,
      filteredAmount: money(num(totals.neto)),
      filteredEarned: money(num(totals.ganado)),
      filteredClawbacks: money(num(totals.ajustes)),
    };
  }

  // ─── Planes ───────────────────────────────────────────────────────────────

  async plans(
    scope: TenantScope,
    storeUuid: string | undefined,
    includeInactive?: boolean,
  ): Promise<CommissionPlanRow[]> {
    const store = await this.storeInfo(scope, storeUuid);

    const plans: Row[] = await this.dataSource.query(
      `
      SELECT p.id::text AS id, p.uuid::text AS uuid, p.name, p.code,
             p.description, p.is_active,
             coalesce(gente.total, 0)::text AS empleados,
             coalesce(gente.nombres, ARRAY[]::text[]) AS nombres,
             coalesce(dev.monto, 0) AS devengado
        FROM commission_plans p
        LEFT JOIN LATERAL (
          SELECT count(*) AS total,
                 array_agg(btrim(e.firstname || ' ' || e.lastname)
                           ORDER BY e.lastname) AS nombres
            FROM employee_commission_plans ecp
            JOIN employees e ON e.id = ecp.employee_id
           WHERE ecp.commission_plan_id = p.id AND ecp.is_active = true
             AND e.deleted_at IS NULL
        ) gente ON true
        LEFT JOIN LATERAL (
          SELECT sum(ce.commission_amount) AS monto
            FROM commission_entries ce
            JOIN commission_rules r ON r.id = ce.commission_rule_id
           WHERE r.commission_plan_id = p.id AND ce.status <> 'CANCELLED'
        ) dev ON true
       WHERE p.store_id = $1
         AND ($2::boolean = true OR p.is_active = true)
       ORDER BY p.is_active DESC, p.name
      `,
      [store.id, includeInactive ?? false],
    );

    const result: CommissionPlanRow[] = [];
    for (const plan of plans) {
      const rules: Row[] = await this.dataSource.query(
        `
        SELECT r.uuid::text AS uuid, r.rule_type::text AS rule_type,
               r.percentage, r.fixed_amount, r.minimum_amount, r.target_amount,
               r.priority::text AS priority, r.is_active,
               pr.name AS product_name, v.uuid::text AS variant_uuid,
               c.name AS category_name, c.uuid::text AS category_uuid,
               coalesce(uso.total, 0)::text AS asientos,
               coalesce(uso.monto, 0) AS devengado
          FROM commission_rules r
          LEFT JOIN product_variants v ON v.id = r.product_variant_id
          LEFT JOIN products pr        ON pr.id = v.product_id
          LEFT JOIN categories c       ON c.id = r.category_id
          LEFT JOIN LATERAL (
            SELECT count(*) AS total, sum(ce.commission_amount) AS monto
              FROM commission_entries ce
             WHERE ce.commission_rule_id = r.id AND ce.status <> 'CANCELLED'
          ) uso ON true
         WHERE r.commission_plan_id = $1
         ORDER BY r.priority DESC, r.id
        `,
        [Number(plan.id)],
      );

      result.push({
        uuid: plan.uuid as string,
        name: plan.name as string,
        code: plan.code,
        description: plan.description,
        isActive: Boolean(plan.is_active),
        ruleCount: rules.length,
        employeeCount: Number(plan.empleados),
        accruedAmount: money(num(plan.devengado)),
        employeeNames: (plan.nombres as unknown as string[]) ?? [],
        rules: rules.map((rule): CommissionRuleRow => ({
          uuid: rule.uuid as string,
          ruleType: rule.rule_type as string,
          percentage: rule.percentage === null ? null : num(rule.percentage),
          fixedAmount:
            rule.fixed_amount === null ? null : money(num(rule.fixed_amount)),
          minimumAmount:
            rule.minimum_amount === null
              ? null
              : money(num(rule.minimum_amount)),
          targetAmount:
            rule.target_amount === null ? null : money(num(rule.target_amount)),
          productName: rule.product_name,
          productVariantUuid: rule.variant_uuid,
          categoryName: rule.category_name,
          categoryUuid: rule.category_uuid,
          priority: Number(rule.priority),
          isActive: Boolean(rule.is_active),
          entryCount: Number(rule.asientos),
          accruedAmount: money(num(rule.devengado)),
        })),
      });
    }

    return result;
  }

  async assignments(
    scope: TenantScope,
    storeUuid?: string,
  ): Promise<PlanAssignmentRow[]> {
    const store = await this.storeInfo(scope, storeUuid);
    const rows: Row[] = await this.dataSource.query(
      `SELECT e.uuid::text AS employee_uuid,
              btrim(e.firstname || ' ' || e.lastname) AS employee_name,
              p.uuid::text AS plan_uuid, p.name AS plan_name,
              ecp.valid_from::text AS valid_from,
              ecp.valid_to::text AS valid_to, ecp.is_active,
              (ecp.is_active
               AND ecp.valid_from <= CURRENT_DATE
               AND (ecp.valid_to IS NULL OR ecp.valid_to >= CURRENT_DATE))
                AS vigente
         FROM employee_commission_plans ecp
         JOIN employees e        ON e.id = ecp.employee_id
         JOIN commission_plans p ON p.id = ecp.commission_plan_id
        WHERE e.store_id = $1 AND e.deleted_at IS NULL
        ORDER BY e.lastname, ecp.valid_from DESC`,
      [store.id],
    );

    return rows.map((row) => ({
      employeeUuid: row.employee_uuid as string,
      employeeName: row.employee_name as string,
      planUuid: row.plan_uuid as string,
      planName: row.plan_name as string,
      validFrom: new Date(row.valid_from as string),
      validTo: date(row.valid_to),
      isActive: Boolean(row.is_active),
      isCurrent: Boolean(row.vigente),
    }));
  }

  // ─── Liquidaciones ────────────────────────────────────────────────────────

  async settlements(
    scope: TenantScope,
    storeUuid: string | undefined,
    employeeUuid?: string,
  ): Promise<SettlementRow[]> {
    const store = await this.storeInfo(scope, storeUuid);
    const rows: Row[] = await this.dataSource.query(
      `SELECT s.uuid::text AS uuid, s.settlement_number,
              e.uuid::text AS employee_uuid,
              btrim(e.firstname || ' ' || e.lastname) AS employee_name,
              s.period_start::text AS period_start,
              s.period_end::text AS period_end,
              s.entry_count::text AS entry_count, s.total_amount, s.status,
              pm.name AS method_name, s.reference, s.notes, s.paid_at,
              NULLIF(btrim(concat_ws(' ', cu.firstname, cu.lastname)), '')
                AS created_by_name,
              NULLIF(btrim(concat_ws(' ', pu.firstname, pu.lastname)), '')
                AS paid_by_name,
              je.entry_number
         FROM commission_settlements s
         JOIN employees e              ON e.id = s.employee_id
         LEFT JOIN payment_methods pm  ON pm.id = s.payment_method_id
         LEFT JOIN users cu            ON cu.id = s.created_by
         LEFT JOIN users pu            ON pu.id = s.paid_by
         LEFT JOIN journal_entries je  ON je.id = s.journal_entry_id
        WHERE s.store_id = $1
          AND ($2::uuid IS NULL OR e.uuid = $2::uuid)
        ORDER BY s.period_end DESC, s.id DESC`,
      [store.id, employeeUuid ?? null],
    );

    return rows.map((row): SettlementRow => {
      const status = row.status as string;
      return {
        uuid: row.uuid as string,
        settlementNumber: row.settlement_number as string,
        employeeUuid: row.employee_uuid as string,
        employeeName: row.employee_name as string,
        periodStart: new Date(row.period_start as string),
        periodEnd: new Date(row.period_end as string),
        entryCount: Number(row.entry_count),
        totalAmount: money(num(row.total_amount)),
        status,
        paymentMethodName: row.method_name,
        reference: row.reference,
        notes: row.notes,
        paidAt: date(row.paid_at),
        createdByName: row.created_by_name,
        paidByName: row.paid_by_name,
        journalEntryNumber: row.entry_number,
        allowedActions: status === 'DRAFT' ? ['PAY', 'CANCEL'] : [],
      };
    });
  }

  // ─── Ayudas ───────────────────────────────────────────────────────────────

  private orderBy(order?: CommissionOrder): string {
    if (order === CommissionOrder.AMOUNT) {
      return 'abs(ce.commission_amount) DESC, ce.id DESC';
    }
    if (order === CommissionOrder.EMPLOYEE) {
      return 'e.lastname, e.firstname, ce.calculated_at DESC';
    }
    return 'ce.calculated_at DESC, ce.id DESC';
  }

  private async storeInfo(
    scope: TenantScope,
    storeUuid?: string,
  ): Promise<{ id: number; timezone: string }> {
    if (storeUuid) {
      const [row]: Row[] = await this.dataSource.query(
        `SELECT id::text AS id,
                coalesce(timezone, 'America/Managua') AS timezone
           FROM stores WHERE uuid = $1 AND id = ANY($2::bigint[])`,
        [storeUuid, scope.effectiveStoreIds],
      );
      if (!row) throw new NotFoundException('Esa tienda no existe.');
      return { id: Number(row.id), timezone: row.timezone as string };
    }

    const [first] = scope.effectiveStoreIds;
    if (first === undefined) {
      throw new NotFoundException('No hay una tienda asignada a esta cuenta.');
    }
    const [row]: Row[] = await this.dataSource.query(
      `SELECT coalesce(timezone, 'America/Managua') AS timezone
         FROM stores WHERE id = $1`,
      [first],
    );
    return {
      id: first,
      timezone: (row?.timezone as string) ?? 'America/Managua',
    };
  }
}
