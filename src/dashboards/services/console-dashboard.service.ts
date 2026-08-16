import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { ConfigType } from '@nestjs/config';

import config from '../../config';
import { PlatformPaymentMethod, SubscriptionStatus } from '../../utils/enums';
import {
  CollectionsSummary,
  ConsoleCollections,
  ConsoleGrowth,
  ConsoleOverview,
  ConsolePortfolio,
  OverdueSummary,
  PlanBreakdownRow,
  PortfolioCounts,
  StatusBreakdownRow,
  TrialEndingRow,
  TrialSummary,
} from '../models/console-dashboard';
import {
  ConsoleCollectionsArgs,
  ConsoleGrowthArgs,
  TrialsEndingArgs,
} from '../dto/console-dashboard.args';

/** Estados de cargo que todavía deben dinero. */
const UNPAID = `('PENDING','PARTIAL','OVERDUE')`;

/** Suscripciones que se consideran clientes vivos para el recurrente. */
const LIVE = `('TRIAL','ACTIVE','OVERDUE')`;

/**
 * Consultas del panel del console.
 *
 * **Este módulo no tiene entidades.** Son agregaciones sobre tablas que ya
 * pertenecen a otros módulos, y se resuelven con SQL directo en lugar del query
 * builder: un `GROUP BY` con varios `FILTER` es legible en SQL e ilegible
 * armado con métodos encadenados.
 *
 * Todo lo que agrupa por fecha convierte a la zona horaria de la plataforma
 * (`config.timezone`). Postgres corre en UTC y Nicaragua es UTC−6: sin
 * convertir, un cobro registrado a las 7 de la noche del último día del mes cae
 * en el mes siguiente, y la recaudación sale mal sin lanzar ningún error.
 */
@Injectable()
export class ConsoleDashboardService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(config.KEY)
    private readonly configService: ConfigType<typeof config>,
  ) {}

  private get tz(): string {
    return this.configService.timezone;
  }

  /**
   * Envoltura tipada de `DataSource.query`, que devuelve `any`.
   *
   * Postgres entrega `numeric` y `bigint` como texto, así que todas las filas
   * son `Record<string, string>` y se convierten explícitamente al mapear. Sin
   * esta envoltura, el `any` se propaga a todo el servicio.
   */
  private rows<T extends Record<string, string>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    return this.dataSource.query(sql, params);
  }

  /**
   * Hoy en la zona de la plataforma, como `YYYY-MM-DD`.
   *
   * Se calcula en Node y no con un `SELECT`: preguntarle la fecha a Postgres
   * costaba un viaje **en serie** antes de poder lanzar el lote de consultas en
   * paralelo, y convertía cada carga del panel en dos etapas en vez de una.
   *
   * `en-CA` da exactamente `YYYY-MM-DD`, y usa la misma base de datos IANA que
   * Postgres. Verificado: ambos devuelven la misma fecha para `America/Managua`.
   */
  private today(): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: this.tz }).format(
      new Date(),
    );
  }

  // ─── Portada ──────────────────────────────────────────────────────────────

  async overview(): Promise<ConsoleOverview> {
    const today = this.today();

    // Un solo lote: las cinco consultas salen a la vez y el tiempo total es el
    // de la más lenta, no la suma.
    const [portfolio, collections, overdue, trials, recurring] =
      await Promise.all([
        this.portfolioCounts(today),
        this.collectionsBetween(this.monthStart(today), today),
        this.overdueSummary(today),
        this.trialSummary(today, 7),
        this.monthlyRecurring(),
      ]);

    return {
      portfolio,
      collections,
      overdue,
      trials,
      monthlyRecurring: recurring,
      generatedAt: new Date(),
    };
  }

  private monthStart(today: string): string {
    return `${today.slice(0, 7)}-01`;
  }

  private async portfolioCounts(today: string): Promise<PortfolioCounts> {
    const [row]: Array<Record<string, string>> = await this.dataSource.query(
      `
      SELECT
        count(*)                                                   AS total,
        count(*) FILTER (WHERE sub.status = 'TRIAL')               AS trial,
        count(*) FILTER (WHERE sub.status = 'ACTIVE')              AS active,
        count(*) FILTER (WHERE sub.status = 'OVERDUE')             AS overdue,
        count(*) FILTER (WHERE sub.status = 'SUSPENDED')           AS suspended,
        count(*) FILTER (WHERE sub.status = 'CANCELLED')           AS cancelled,
        count(*) FILTER (
          WHERE (s.created_at AT TIME ZONE $1)::date >= date_trunc('month', $2::date)
        )                                                          AS new_this_month
        FROM stores s
        LEFT JOIN store_subscriptions sub ON sub.store_id = s.id
       WHERE s.deleted_at IS NULL
      `,
      [this.tz, today],
    );

    return {
      total: Number(row.total),
      trial: Number(row.trial),
      active: Number(row.active),
      overdue: Number(row.overdue),
      suspended: Number(row.suspended),
      cancelled: Number(row.cancelled),
      newThisMonth: Number(row.new_this_month),
    };
  }

  /**
   * Emitido y cobrado de un rango.
   *
   * Son dos preguntas distintas y no tienen por qué coincidir: lo emitido se
   * mide por `period_start` del cargo, lo cobrado por `paid_at` del pago. Se
   * cobra en un mes lo emitido en otro, y eso es normal.
   */
  private async collectionsBetween(
    from: string,
    to: string,
  ): Promise<CollectionsSummary> {
    const [charges]: Array<Record<string, string>> =
      await this.dataSource.query(
        `
      SELECT
        coalesce(sum(amount), 0)                    AS charged,
        coalesce(sum(amount - paid_amount), 0)      AS pending,
        count(*)                                    AS charge_count
        FROM platform_charges
       WHERE status <> 'CANCELLED'
         AND period_start BETWEEN $1::date AND $2::date
      `,
        [from, to],
      );

    const [payments]: Array<Record<string, string>> =
      await this.dataSource.query(
        `
      SELECT
        coalesce(sum(amount), 0) AS collected,
        count(*)                 AS payment_count
        FROM platform_payments
       WHERE (paid_at AT TIME ZONE $1)::date BETWEEN $2::date AND $3::date
      `,
        [this.tz, from, to],
      );

    return {
      charged: Number(charges.charged),
      pending: Number(charges.pending),
      chargeCount: Number(charges.charge_count),
      collected: Number(payments.collected),
      paymentCount: Number(payments.payment_count),
    };
  }

  private async overdueSummary(today: string): Promise<OverdueSummary> {
    const [row]: Array<Record<string, string | null>> =
      await this.dataSource.query(
        `
      SELECT
        count(DISTINCT store_id)                    AS store_count,
        coalesce(sum(amount - paid_amount), 0)      AS amount,
        coalesce(max($1::date - due_date), 0)       AS oldest_days
        FROM platform_charges
       WHERE status IN ${UNPAID}
         AND due_date < $1::date
      `,
        [today],
      );

    return {
      storeCount: Number(row.store_count),
      amount: Number(row.amount),
      oldestDays: Number(row.oldest_days),
    };
  }

  private async trialSummary(
    today: string,
    days: number,
  ): Promise<TrialSummary> {
    const [row]: Array<Record<string, string>> = await this.dataSource.query(
      `
      SELECT
        count(*)                                                       AS active,
        count(*) FILTER (
          WHERE (trial_ends_at AT TIME ZONE $1)::date
                BETWEEN $2::date AND ($2::date + $3::int)
        )                                                              AS ending_soon,
        count(*) FILTER (
          WHERE (trial_ends_at AT TIME ZONE $1)::date < $2::date
        )                                                              AS expired
        FROM store_subscriptions
       WHERE status = 'TRIAL'
      `,
      [this.tz, today, days],
    );

    return {
      active: Number(row.active),
      endingSoon: Number(row.ending_soon),
      expired: Number(row.expired),
    };
  }

  /**
   * Ingreso recurrente: lo pactado con las tiendas vivas.
   *
   * Usa `agreed_price` y cae al precio de lista del plan solo si no se pactó
   * nada. La venta es presencial y el precio se negocia, así que el precio de
   * lista miente sobre lo que de verdad entra cada mes.
   */
  private async monthlyRecurring(): Promise<number> {
    const [row]: Array<{ total: string }> = await this.dataSource.query(
      `
      SELECT coalesce(sum(coalesce(sub.agreed_price, p.reference_price)), 0) AS total
        FROM store_subscriptions sub
        JOIN plans p ON p.id = sub.plan_id
       WHERE sub.status IN ${LIVE}
      `,
    );
    return Number(row.total);
  }

  // ─── Sub-página: cartera ──────────────────────────────────────────────────

  async portfolio(): Promise<ConsolePortfolio> {
    const [byPlan, byStatus, byBusinessType, recurring] = await Promise.all([
      // `store_count` cuenta todas las suscripciones del plan; `monthly_value`
      // solo las vivas. Una tienda suspendida sigue siendo cartera, pero no
      // está pagando: contarla en el recurrente lo inflaría.
      this.rows(`
        SELECT p.code AS plan_code, p.name AS plan_name,
               count(sub.id) AS store_count,
               coalesce(sum(coalesce(sub.agreed_price, p.reference_price))
                        FILTER (WHERE sub.status IN ${LIVE}), 0) AS monthly_value
          FROM plans p
          LEFT JOIN store_subscriptions sub ON sub.plan_id = p.id
         GROUP BY p.id, p.code, p.name, p.sort_order
         ORDER BY p.sort_order, p.code
      `),

      this.rows(`
        SELECT sub.status,
               count(*) AS store_count,
               coalesce(sum(coalesce(sub.agreed_price, p.reference_price)), 0) AS monthly_value
          FROM store_subscriptions sub
          JOIN plans p ON p.id = sub.plan_id
         GROUP BY sub.status
         ORDER BY sub.status
      `),

      this.rows(`
        SELECT bt.code, bt.name, count(s.id) AS store_count
          FROM business_types bt
          LEFT JOIN stores s
                 ON s.business_type_id = bt.id AND s.deleted_at IS NULL
         GROUP BY bt.id, bt.code, bt.name
         ORDER BY bt.name
      `),

      this.monthlyRecurring(),
    ]);

    const byPlanRows: PlanBreakdownRow[] = byPlan.map((r) => ({
      planCode: r.plan_code,
      planName: r.plan_name,
      storeCount: Number(r.store_count),
      monthlyValue: Number(r.monthly_value),
    }));

    const byStatusRows: StatusBreakdownRow[] = byStatus.map((r) => ({
      status: r.status as SubscriptionStatus,
      storeCount: Number(r.store_count),
      monthlyValue: Number(r.monthly_value),
    }));

    return {
      byPlan: byPlanRows,
      byStatus: byStatusRows,
      byBusinessType: byBusinessType.map((r) => ({
        code: r.code,
        name: r.name,
        storeCount: Number(r.store_count),
      })),
      // Se deriva de los estados y no de los planes: los tres cortes son la
      // misma población y el total de arriba tiene que coincidir con la suma
      // de cualquiera de ellos.
      total: byStatusRows.reduce((acc, r) => acc + r.storeCount, 0),
      monthlyRecurring: recurring,
    };
  }

  // ─── Sub-página: cobranza ─────────────────────────────────────────────────

  async collections(args: ConsoleCollectionsArgs): Promise<ConsoleCollections> {
    const today = this.today();
    const from = args.from
      ? args.from.toISOString().slice(0, 10)
      : this.monthStart(today);
    const to = args.to ? args.to.toISOString().slice(0, 10) : today;

    const [summary, byMethod, byChargeStatus] = await Promise.all([
      this.collectionsBetween(from, to),

      this.rows(
        `
        SELECT method, coalesce(sum(amount), 0) AS amount, count(*) AS count
          FROM platform_payments
         WHERE (paid_at AT TIME ZONE $1)::date BETWEEN $2::date AND $3::date
         GROUP BY method
         ORDER BY amount DESC
        `,
        [this.tz, from, to],
      ),

      this.rows(
        `
        SELECT status, count(*) AS count, coalesce(sum(amount), 0) AS amount
          FROM platform_charges
         WHERE period_start BETWEEN $1::date AND $2::date
         GROUP BY status
         ORDER BY status
        `,
        [from, to],
      ),
    ]);

    return {
      summary,
      byMethod: byMethod.map((r) => ({
        method: r.method as PlatformPaymentMethod,
        amount: Number(r.amount),
        count: Number(r.count),
      })),
      byChargeStatus: byChargeStatus.map((r) => ({
        status: r.status,
        count: Number(r.count),
        amount: Number(r.amount),
      })),
      from: new Date(`${from}T00:00:00Z`),
      to: new Date(`${to}T00:00:00Z`),
    };
  }

  // ─── Sub-página: evolución ────────────────────────────────────────────────

  /**
   * Serie mensual sin huecos.
   *
   * La serie de meses se genera con `generate_series` y las métricas se pegan
   * con `LEFT JOIN`: un mes sin actividad tiene que aparecer en cero, no
   * desaparecer. Si falta, el gráfico dibuja una línea recta entre dos meses
   * separados y sugiere una continuidad que no existió.
   */
  async growth(args: ConsoleGrowthArgs): Promise<ConsoleGrowth> {
    const rows = await this.rows(
      `
      WITH meses AS (
        SELECT generate_series(
          date_trunc('month', (CURRENT_TIMESTAMP AT TIME ZONE $1)) - make_interval(months => $2::int - 1),
          date_trunc('month', (CURRENT_TIMESTAMP AT TIME ZONE $1)),
          '1 month'
        )::date AS mes
      ),
      altas AS (
        SELECT date_trunc('month', (s.created_at AT TIME ZONE $1))::date AS mes,
               count(*) AS n
          FROM stores s
         WHERE s.deleted_at IS NULL
         GROUP BY 1
      ),
      bajas AS (
        SELECT date_trunc('month', (sub.updated_at AT TIME ZONE $1))::date AS mes,
               count(*) AS n
          FROM store_subscriptions sub
         WHERE sub.status = 'CANCELLED'
         GROUP BY 1
      ),
      emitido AS (
        SELECT date_trunc('month', period_start)::date AS mes,
               coalesce(sum(amount), 0) AS total
          FROM platform_charges
         WHERE status <> 'CANCELLED'
         GROUP BY 1
      ),
      cobrado AS (
        SELECT date_trunc('month', (paid_at AT TIME ZONE $1))::date AS mes,
               coalesce(sum(amount), 0) AS total
          FROM platform_payments
         GROUP BY 1
      )
      SELECT to_char(m.mes, 'YYYY-MM')      AS month,
             coalesce(a.n, 0)               AS new_stores,
             coalesce(b.n, 0)               AS churned_stores,
             coalesce(e.total, 0)           AS charged,
             coalesce(c.total, 0)           AS collected
        FROM meses m
        LEFT JOIN altas   a ON a.mes = m.mes
        LEFT JOIN bajas   b ON b.mes = m.mes
        LEFT JOIN emitido e ON e.mes = m.mes
        LEFT JOIN cobrado c ON c.mes = m.mes
       ORDER BY m.mes
      `,
      [this.tz, args.months],
    );

    return {
      points: rows.map((r) => ({
        month: r.month,
        newStores: Number(r.new_stores),
        churnedStores: Number(r.churned_stores),
        charged: Number(r.charged),
        collected: Number(r.collected),
      })),
    };
  }

  // ─── Sub-página: trials por vencer ────────────────────────────────────────

  async trialsEnding(args: TrialsEndingArgs): Promise<TrialEndingRow[]> {
    const rows = await this.rows(
      `
      SELECT s.uuid::text                                          AS store_uuid,
             s.name                                                AS store_name,
             p.name                                                AS plan_name,
             sub.trial_ends_at                                     AS trial_ends_at,
             ((sub.trial_ends_at AT TIME ZONE $1)::date
              - (CURRENT_TIMESTAMP AT TIME ZONE $1)::date)         AS days_left
        FROM store_subscriptions sub
        JOIN stores s ON s.id = sub.store_id AND s.deleted_at IS NULL
        JOIN plans  p ON p.id = sub.plan_id
       WHERE sub.status = 'TRIAL'
         AND sub.trial_ends_at IS NOT NULL
         AND (sub.trial_ends_at AT TIME ZONE $1)::date
             <= (CURRENT_TIMESTAMP AT TIME ZONE $1)::date + $2::int
       ORDER BY sub.trial_ends_at ASC
      `,
      [this.tz, args.days],
    );

    return rows.map((r) => ({
      storeUuid: r.store_uuid,
      storeName: r.store_name,
      planName: r.plan_name,
      trialEndsAt: new Date(r.trial_ends_at),
      daysLeft: Number(r.days_left),
    }));
  }
}
