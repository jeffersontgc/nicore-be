import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { CashSessionStatus, PaymentMethodType } from '../../utils/enums';
import {
  StoreCashReport,
  StoreCashSessionRow,
  StoreCashierRow,
  StoreCreditReport,
  StoreDailyPoint,
  StoreDebtorRow,
  StoreExpensesReport,
  StoreInventoryReport,
  StoreProductPerformance,
  StoreProductRow,
  StoreReportPeriod,
  StoreReportSummary,
  StoreSalesBreakdown,
  StoreSalesTrend,
  StoreStockRow,
} from '../models/store-reports';
import {
  StoreCreditReportArgs,
  StoreInventoryReportArgs,
  StoreReportArgs,
  StoreReportTopArgs,
  StoreSalesTrendArgs,
} from '../dto/store-reports.args';

/** Estados que no son una venta cerrada y por tanto no suman. */
const NOT_A_SALE = `('CANCELLED','DRAFT')`;

/** Estados de gasto y de compra que todavía no son un compromiso real. */
const NOT_COMMITTED = `('DRAFT','CANCELLED')`;

/**
 * Tope del rango, en días.
 *
 * La serie diaria genera una fila por día: sin tope, un rango de diez años
 * devuelve 3.650 puntos que ningún gráfico puede pintar y que la pantalla tiene
 * que descargar igual. Un año y un día cubre "todo el año pasado".
 */
const MAX_RANGE_DAYS = 366;

const MS_PER_DAY = 86_400_000;

/** Cuántas sesiones de caja se listan como máximo en el detalle. */
const MAX_SESSIONS = 200;

/** Lo que hace falta saber de la tienda antes de poder medir nada. */
interface ReportContext {
  storeId: number;
  timezone: string;
  currencyCode: string;
  taxEnabled: boolean;
  sessionPerUser: boolean;
  branchId: number | null;
  branchName: string | null;
  from: string;
  to: string;
}

/** `$1` tienda, `$2` sucursal, `$3` zona, `$4` desde, `$5` hasta. */
type BaseParams = [number, number | null, string, string, string];

/** `$1` tienda, `$2` sucursal, `$3` desde, `$4` hasta — para columnas `date`. */
type DateParams = [number, number | null, string, string];

/** Fila cruda: Postgres entrega `numeric` y `bigint` como texto. */
type Row = Record<string, string | null>;

/**
 * Reportes de la tienda.
 *
 * **Este módulo no tiene entidades.** Igual que el panel del console, son
 * agregaciones sobre tablas de otros módulos resueltas con SQL directo: un
 * `GROUP BY` con varios `FILTER` es legible en SQL e ilegible armado con el
 * query builder. Ver docs/dashboards.md.
 *
 * Tres reglas gobiernan todo lo que hay aquí, y las tres dan números
 * equivocados **sin lanzar ningún error** si se ignoran
 * (docs/sales-history.md):
 *
 * 1. **La fecha se agrupa en la zona de la tienda** (`stores.timezone`), no en
 *    UTC ni en la de la plataforma. Sin convertir, toda venta posterior a las
 *    seis de la tarde cae en el día siguiente y el reporte no cuadra con lo que
 *    el dueño contó en la caja.
 * 2. **`completed_at` define el día**, con `created_at` de respaldo: una venta
 *    abierta a las 11:55 PM y cobrada a las 12:05 AM pertenece al día en que se
 *    cobró.
 * 3. **"Vendió" y "entró" son dos números distintos.** La venta fiada es venta
 *    y no entra dinero; el abono entra dinero y no es venta de hoy.
 *
 * Y una cuarta, de aislamiento: `storeUuid` es obligatorio y `TenantGuard` ya
 * lo verificó contra la membresía antes de llegar aquí. El servicio nunca
 * resuelve por su cuenta el uuid de una tienda.
 */
@Injectable()
export class StoreReportsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Envoltura tipada de `DataSource.query`, que devuelve `any`.
   *
   * Sin ella el `any` se propaga a todo el servicio. Por defecto las filas son
   * de texto —así las entrega Postgres para `numeric` y `bigint`— y se
   * convierten explícitamente al mapear.
   */
  private rows<T extends object = Row>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    return this.dataSource.query(sql, params);
  }

  // ─── Contexto ─────────────────────────────────────────────────────────────

  /**
   * Resuelve tienda, zona, sucursal y rango antes de lanzar nada.
   *
   * Cuesta **un viaje en serie** antes del lote en paralelo, y es inevitable:
   * a diferencia del console —que tiene una zona fija en configuración— aquí la
   * zona sale de la fila de la tienda, y sin ella no se pueden calcular ni las
   * fechas por defecto ni ninguna agrupación por día.
   */
  private async context(
    scope: TenantScope,
    args: {
      storeUuid: string;
      branchUuid?: string;
      from?: string;
      to?: string;
    },
  ): Promise<ReportContext> {
    const storeId = scope.requestedStoreId;
    if (!storeId) {
      // No debería ocurrir: `storeUuid` es obligatorio y TenantGuard lo
      // resuelve. Si falta, es que el resolver olvidó el guard.
      throw new ForbiddenException('El reporte necesita una tienda concreta');
    }

    const [store] = await this.rows<{
      timezone: string;
      currency_code: string;
      tax_enabled: boolean;
      cash_session_per_user: boolean;
    }>(
      `
      SELECT s.timezone,
             s.currency_code,
             coalesce(st.tax_enabled, false)           AS tax_enabled,
             coalesce(st.cash_session_per_user, true)  AS cash_session_per_user
        FROM stores s
        LEFT JOIN store_settings st ON st.store_id = s.id
       WHERE s.id = $1
      `,
      [storeId],
    );

    if (!store) throw new NotFoundException('Tienda no encontrada');

    let branchId: number | null = null;
    let branchName: string | null = null;

    if (args.branchUuid) {
      // La sucursal se busca **dentro de la tienda ya verificada**: una de otro
      // negocio responde "no encontrada" en vez de delatar que existe.
      const [branch] = await this.rows<{ id: string; name: string }>(
        `
        SELECT id, name
          FROM store_branches
         WHERE uuid = $1 AND store_id = $2 AND deleted_at IS NULL
         LIMIT 1
        `,
        [args.branchUuid, storeId],
      );
      if (!branch) {
        throw new NotFoundException(
          `Sucursal ${args.branchUuid} no encontrada`,
        );
      }
      branchId = Number(branch.id);
      branchName = branch.name;
    }

    const timezone = store.timezone;
    const today = this.today(timezone);
    const from = args.from?.slice(0, 10) ?? `${today.slice(0, 7)}-01`;
    const to = args.to?.slice(0, 10) ?? today;

    if (from > to) {
      throw new BadRequestException('La fecha inicial es posterior a la final');
    }

    const days =
      (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
        MS_PER_DAY +
      1;
    if (days > MAX_RANGE_DAYS) {
      throw new BadRequestException(
        `El rango no puede pasar de ${MAX_RANGE_DAYS} días`,
      );
    }

    return {
      storeId,
      timezone,
      currencyCode: store.currency_code,
      taxEnabled: store.tax_enabled,
      sessionPerUser: store.cash_session_per_user,
      branchId,
      branchName,
      from,
      to,
    };
  }

  /**
   * Hoy en la zona de la tienda, como `YYYY-MM-DD`.
   *
   * Se calcula en Node y no con un `SELECT`: preguntárselo a Postgres costaría
   * otro viaje en serie. `en-CA` da exactamente `YYYY-MM-DD` y usa la misma
   * base IANA que Postgres.
   */
  private today(timezone: string): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(
      new Date(),
    );
  }

  private baseParams(ctx: ReportContext): BaseParams {
    return [ctx.storeId, ctx.branchId, ctx.timezone, ctx.from, ctx.to];
  }

  private dateParams(ctx: ReportContext): DateParams {
    return [ctx.storeId, ctx.branchId, ctx.from, ctx.to];
  }

  private period(ctx: ReportContext): StoreReportPeriod {
    return {
      from: ctx.from,
      to: ctx.to,
      timezone: ctx.timezone,
      currencyCode: ctx.currencyCode,
      taxEnabled: ctx.taxEnabled,
      branchName: ctx.branchName,
    };
  }

  /**
   * Filtro común de ventas: tienda, sucursal, estado y día en la zona local.
   *
   * `$2::bigint IS NULL` deja fuera el filtro de sucursal cuando no se pidió
   * ninguna, sin tener que armar dos variantes de cada consulta.
   */
  private static readonly SALES_WHERE = `
        s.store_id = $1
    AND ($2::bigint IS NULL OR s.store_branch_id = $2::bigint)
    AND s.status NOT IN ${NOT_A_SALE}
    AND (COALESCE(s.completed_at, s.created_at) AT TIME ZONE $3)::date
        BETWEEN $4::date AND $5::date`;

  // ─── Portada ──────────────────────────────────────────────────────────────

  async summary(
    scope: TenantScope,
    args: StoreReportArgs,
  ): Promise<StoreReportSummary> {
    const ctx = await this.context(scope, args);

    // Un solo lote: el tiempo total es el de la consulta más lenta y no la
    // suma de las seis.
    const [sales, returns, credit, profit, expenses, daily] = await Promise.all(
      [
        this.salesTotals(ctx),
        this.returnTotals(ctx),
        this.creditFlows(ctx),
        this.profitTotals(ctx),
        this.expenseTotals(ctx),
        this.dailySeries(ctx),
      ],
    );

    const { returned } = returns;
    const netSold = sales.sold - returned;
    const grossProfit = profit.revenue - profit.cost;

    return {
      period: this.period(ctx),
      sales: {
        sold: sales.sold,
        returned,
        netSold,
        paidOnSale: sales.paidOnSale,
        credited: sales.credited,
        creditPayments: credit.payments,
        // Lo que de verdad entró: lo pagado en el mostrador más los abonos,
        // menos lo devuelto. La parte fiada de una venta no cuenta aquí.
        collected: sales.paidOnSale + credit.payments - returned,
        subtotal: sales.subtotal,
        discountTotal: sales.discountTotal,
        taxTotal: sales.taxTotal,
        saleCount: sales.saleCount,
        cancelledCount: sales.cancelledCount,
        returnCount: returns.returnCount,
        averageTicket: sales.saleCount ? netSold / sales.saleCount : 0,
        itemQuantity: profit.quantity,
      },
      profit: {
        revenue: profit.revenue,
        cost: profit.cost,
        profit: grossProfit,
        margin: profit.revenue ? (grossProfit / profit.revenue) * 100 : 0,
        linesWithoutCost: profit.linesWithoutCost,
        totalLines: profit.totalLines,
      },
      expenses: expenses.total,
      operatingResult: grossProfit - expenses.total,
      daily,
      generatedAt: new Date(),
    };
  }

  private async salesTotals(ctx: ReportContext): Promise<{
    sold: number;
    subtotal: number;
    discountTotal: number;
    taxTotal: number;
    paidOnSale: number;
    credited: number;
    saleCount: number;
    cancelledCount: number;
  }> {
    // Las canceladas entran en la consulta pero **no en las sumas**: el dueño
    // cuenta tickets y si desaparecen no le da la cuenta. Los borradores no
    // aparecen en ningún lado: nunca fueron una venta.
    const [row] = await this.rows(
      `
      SELECT
        coalesce(sum(s.total)          FILTER (WHERE s.status <> 'CANCELLED'), 0) AS sold,
        coalesce(sum(s.subtotal)       FILTER (WHERE s.status <> 'CANCELLED'), 0) AS subtotal,
        coalesce(sum(s.discount_total) FILTER (WHERE s.status <> 'CANCELLED'), 0) AS discount_total,
        coalesce(sum(s.tax_total)      FILTER (WHERE s.status <> 'CANCELLED'), 0) AS tax_total,
        coalesce(sum(s.paid_total)     FILTER (WHERE s.status <> 'CANCELLED'), 0) AS paid_total,
        coalesce(sum(s.credit_amount)  FILTER (WHERE s.status <> 'CANCELLED'), 0) AS credit_amount,
        count(*) FILTER (WHERE s.status <> 'CANCELLED')                           AS sale_count,
        count(*) FILTER (WHERE s.status =  'CANCELLED')                           AS cancelled_count
        FROM sales s
       WHERE s.store_id = $1
         AND ($2::bigint IS NULL OR s.store_branch_id = $2::bigint)
         AND s.status <> 'DRAFT'
         AND (COALESCE(s.completed_at, s.created_at) AT TIME ZONE $3)::date
             BETWEEN $4::date AND $5::date
      `,
      this.baseParams(ctx),
    );

    return {
      sold: Number(row.sold),
      subtotal: Number(row.subtotal),
      discountTotal: Number(row.discount_total),
      taxTotal: Number(row.tax_total),
      paidOnSale: Number(row.paid_total),
      credited: Number(row.credit_amount),
      saleCount: Number(row.sale_count),
      cancelledCount: Number(row.cancelled_count),
    };
  }

  /** `sale_returns` no tiene `completed_at`: su fecha es `created_at`. */
  private async returnTotals(
    ctx: ReportContext,
  ): Promise<{ returned: number; returnCount: number }> {
    const [row] = await this.rows(
      `
      SELECT coalesce(sum(r.total), 0) AS total, count(*) AS n
        FROM sale_returns r
       WHERE r.store_id = $1
         AND ($2::bigint IS NULL OR r.store_branch_id = $2::bigint)
         AND r.status <> 'CANCELLED'
         AND (r.created_at AT TIME ZONE $3)::date BETWEEN $4::date AND $5::date
      `,
      this.baseParams(ctx),
    );

    return { returned: Number(row.total), returnCount: Number(row.n) };
  }

  /** Lo fiado y lo abonado del período, desde la cuenta de crédito. */
  private async creditFlows(
    ctx: ReportContext,
  ): Promise<{ charges: number; payments: number }> {
    const [row] = await this.rows(
      `
      SELECT
        coalesce(sum(t.amount) FILTER (WHERE t.transaction_type = 'CHARGE'),  0) AS charges,
        coalesce(sum(t.amount) FILTER (WHERE t.transaction_type = 'PAYMENT'), 0) AS payments
        FROM customer_credit_transactions t
        JOIN customer_credit_accounts a ON a.id = t.credit_account_id
       WHERE a.store_id = $1
         AND ($2::bigint IS NULL OR t.store_branch_id = $2::bigint)
         AND (t.created_at AT TIME ZONE $3)::date BETWEEN $4::date AND $5::date
      `,
      this.baseParams(ctx),
    );

    return { charges: Number(row.charges), payments: Number(row.payments) };
  }

  private async profitTotals(ctx: ReportContext): Promise<{
    revenue: number;
    cost: number;
    quantity: number;
    totalLines: number;
    linesWithoutCost: number;
  }> {
    // El ingreso va **sin impuesto**: con precio inclusivo el IVA está dentro
    // del precio de estante, y contarlo como ingreso infla el margen con
    // dinero que es del fisco. Ver docs/taxes.md.
    const [row] = await this.rows(
      `
      SELECT
        coalesce(sum(i.total - i.tax_amount), 0)                          AS revenue,
        coalesce(sum(i.quantity * coalesce(i.cost_price_snapshot, 0)), 0) AS cost,
        coalesce(sum(i.quantity), 0)                                      AS quantity,
        count(*)                                                          AS total_lines,
        count(*) FILTER (WHERE i.cost_price_snapshot IS NULL)             AS lines_without_cost
        FROM sale_items i
        JOIN sales s ON s.id = i.sale_id
       WHERE ${StoreReportsService.SALES_WHERE}
      `,
      this.baseParams(ctx),
    );

    return {
      revenue: Number(row.revenue),
      cost: Number(row.cost),
      quantity: Number(row.quantity),
      totalLines: Number(row.total_lines),
      linesWithoutCost: Number(row.lines_without_cost),
    };
  }

  /** `expense_date` es `date`, no `timestamptz`: no hay zona que convertir. */
  private async expenseTotals(ctx: ReportContext): Promise<{
    total: number;
    paid: number;
    outstanding: number;
    count: number;
  }> {
    const [row] = await this.rows(
      `
      SELECT coalesce(sum(e.total), 0)               AS total,
             coalesce(sum(e.paid_total), 0)          AS paid,
             coalesce(sum(e.outstanding_amount), 0)  AS outstanding,
             count(*)                                AS n
        FROM expenses e
       WHERE e.store_id = $1
         AND ($2::bigint IS NULL OR e.store_branch_id = $2::bigint)
         AND e.deleted_at IS NULL
         AND e.status NOT IN ${NOT_COMMITTED}
         AND e.expense_date BETWEEN $3::date AND $4::date
      `,
      this.dateParams(ctx),
    );

    return {
      total: Number(row.total),
      paid: Number(row.paid),
      outstanding: Number(row.outstanding),
      count: Number(row.n),
    };
  }

  /**
   * Serie diaria sin huecos.
   *
   * Los días se generan con `generate_series` y las tres corrientes —ventas,
   * abonos y devoluciones— se pegan con `LEFT JOIN`. Un domingo cerrado tiene
   * que aparecer en cero: si desapareciera, el gráfico dibujaría una recta
   * entre el sábado y el lunes y sugeriría una continuidad que no existió.
   */
  private async dailySeries(ctx: ReportContext): Promise<StoreDailyPoint[]> {
    const rows = await this.rows(
      `
      WITH dias AS (
        SELECT generate_series($4::date, $5::date, '1 day')::date AS dia
      ),
      ventas AS (
        SELECT (COALESCE(s.completed_at, s.created_at) AT TIME ZONE $3)::date AS dia,
               sum(s.total)         AS sold,
               sum(s.paid_total)    AS paid,
               sum(s.credit_amount) AS credited,
               count(*)             AS n
          FROM sales s
         WHERE ${StoreReportsService.SALES_WHERE}
         GROUP BY 1
      ),
      abonos AS (
        SELECT (t.created_at AT TIME ZONE $3)::date AS dia,
               sum(t.amount) AS amount
          FROM customer_credit_transactions t
          JOIN customer_credit_accounts a ON a.id = t.credit_account_id
         WHERE a.store_id = $1
           AND ($2::bigint IS NULL OR t.store_branch_id = $2::bigint)
           AND t.transaction_type = 'PAYMENT'
           AND (t.created_at AT TIME ZONE $3)::date BETWEEN $4::date AND $5::date
         GROUP BY 1
      ),
      devoluciones AS (
        SELECT (r.created_at AT TIME ZONE $3)::date AS dia,
               sum(r.total) AS amount
          FROM sale_returns r
         WHERE r.store_id = $1
           AND ($2::bigint IS NULL OR r.store_branch_id = $2::bigint)
           AND r.status <> 'CANCELLED'
           AND (r.created_at AT TIME ZONE $3)::date BETWEEN $4::date AND $5::date
         GROUP BY 1
      )
      SELECT to_char(d.dia, 'YYYY-MM-DD')                                          AS day,
             coalesce(v.sold, 0)                                                   AS sold,
             coalesce(v.paid, 0) + coalesce(ab.amount, 0) - coalesce(dv.amount, 0) AS collected,
             coalesce(v.credited, 0)                                               AS credited,
             coalesce(v.n, 0)                                                      AS sale_count
        FROM dias d
        LEFT JOIN ventas       v  ON v.dia  = d.dia
        LEFT JOIN abonos       ab ON ab.dia = d.dia
        LEFT JOIN devoluciones dv ON dv.dia = d.dia
       ORDER BY d.dia
      `,
      this.baseParams(ctx),
    );

    return rows.map((r) => ({
      day: r.day as string,
      sold: Number(r.sold),
      collected: Number(r.collected),
      credited: Number(r.credited),
      saleCount: Number(r.sale_count),
    }));
  }

  // ─── Desgloses de la venta ────────────────────────────────────────────────

  async breakdown(
    scope: TenantScope,
    args: StoreReportArgs,
  ): Promise<StoreSalesBreakdown> {
    const ctx = await this.context(scope, args);
    const params = this.baseParams(ctx);
    const where = StoreReportsService.SALES_WHERE;

    const [byPaymentMethod, byBranch, bySeller, byHour, byWeekday] =
      await Promise.all([
        this.rows(
          `
          SELECT pm.name                      AS name,
                 pm.type::text                AS type,
                 coalesce(sum(p.amount), 0)   AS amount,
                 count(*)                     AS n
            FROM sale_payments p
            JOIN sales s            ON s.id  = p.sale_id
            JOIN payment_methods pm ON pm.id = p.payment_method_id
           WHERE ${where}
             AND p.status = 'COMPLETED'
           GROUP BY pm.id, pm.name, pm.type
           ORDER BY amount DESC
          `,
          params,
        ),

        this.rows(
          `
          SELECT b.uuid::text                       AS branch_uuid,
                 b.name                             AS branch_name,
                 coalesce(sum(s.total), 0)          AS sold,
                 coalesce(sum(s.credit_amount), 0)  AS credited,
                 count(*)                           AS n
            FROM sales s
            JOIN store_branches b ON b.id = s.store_branch_id
           WHERE ${where}
           GROUP BY b.id, b.uuid, b.name
           ORDER BY sold DESC
          `,
          params,
        ),

        // Quién registró la venta: `created_by`, nunca `sale_sellers`.
        // Ver docs/sales-history.md, regla 4.
        this.rows(
          `
          SELECT u.uuid::text AS user_uuid,
                 coalesce(NULLIF(btrim(concat_ws(' ', u.firstname, u.lastname)), ''),
                          u.email)                  AS name,
                 coalesce(sum(s.total), 0)          AS sold,
                 coalesce(sum(s.credit_amount), 0)  AS credited,
                 count(*)                           AS n
            FROM sales s
            JOIN users u ON u.id = s.created_by
           WHERE ${where}
           GROUP BY u.id, u.uuid, u.firstname, u.lastname, u.email
           ORDER BY sold DESC
          `,
          params,
        ),

        // Las 24 horas, incluidas las cerradas: un hueco en el gráfico de horas
        // punta se lee como "falta el dato", no como "no se vendió".
        this.rows(
          `
          WITH horas AS (SELECT generate_series(0, 23) AS hour),
          ventas AS (
            SELECT EXTRACT(HOUR FROM (COALESCE(s.completed_at, s.created_at) AT TIME ZONE $3))::int AS hour,
                   sum(s.total) AS sold,
                   count(*)     AS n
              FROM sales s
             WHERE ${where}
             GROUP BY 1
          )
          SELECT h.hour               AS hour,
                 coalesce(v.sold, 0)  AS sold,
                 coalesce(v.n, 0)     AS n
            FROM horas h
            LEFT JOIN ventas v ON v.hour = h.hour
           ORDER BY h.hour
          `,
          params,
        ),

        this.rows(
          `
          WITH semana AS (SELECT generate_series(0, 6) AS weekday),
          ventas AS (
            SELECT EXTRACT(DOW FROM (COALESCE(s.completed_at, s.created_at) AT TIME ZONE $3))::int AS weekday,
                   sum(s.total) AS sold,
                   count(*)     AS n
              FROM sales s
             WHERE ${where}
             GROUP BY 1
          )
          SELECT w.weekday            AS weekday,
                 coalesce(v.sold, 0)  AS sold,
                 coalesce(v.n, 0)     AS n
            FROM semana w
            LEFT JOIN ventas v ON v.weekday = w.weekday
           ORDER BY w.weekday
          `,
          params,
        ),
      ]);

    return {
      period: this.period(ctx),
      byPaymentMethod: byPaymentMethod.map((r) => ({
        name: r.name as string,
        type: r.type as PaymentMethodType,
        amount: Number(r.amount),
        count: Number(r.n),
      })),
      byBranch: byBranch.map((r) => ({
        branchUuid: r.branch_uuid as string,
        branchName: r.branch_name as string,
        sold: Number(r.sold),
        credited: Number(r.credited),
        saleCount: Number(r.n),
      })),
      bySeller: bySeller.map((r) => {
        const saleCount = Number(r.n);
        const sold = Number(r.sold);
        return {
          userUuid: r.user_uuid as string,
          // Sin nombre se enseña el correo: una fila en blanco no le dice a
          // nadie de quién es ese total.
          name: r.name as string,
          sold,
          credited: Number(r.credited),
          saleCount,
          averageTicket: saleCount ? sold / saleCount : 0,
        };
      }),
      byHour: byHour.map((r) => ({
        hour: Number(r.hour),
        sold: Number(r.sold),
        saleCount: Number(r.n),
      })),
      byWeekday: byWeekday.map((r) => ({
        weekday: Number(r.weekday),
        sold: Number(r.sold),
        saleCount: Number(r.n),
      })),
    };
  }

  // ─── Productos ────────────────────────────────────────────────────────────

  /**
   * Los tres rankings son tres consultas y no un recorte del mismo listado.
   *
   * "Los que más facturan", "los que más salen" y "los que más dejan" son
   * conjuntos distintos: un quintal de arroz factura mucho y deja poco; un
   * paquete de chicles al revés. Ordenar una sola lista en Node daría el top
   * correcto solo para el criterio con el que se pidió.
   */
  async products(
    scope: TenantScope,
    args: StoreReportTopArgs,
  ): Promise<StoreProductPerformance> {
    const ctx = await this.context(scope, args);
    const params = this.baseParams(ctx);
    const withLimit = [...params, args.limit];
    const where = StoreReportsService.SALES_WHERE;

    const [byRevenue, byQuantity, byProfit, byCategory, unsold] =
      await Promise.all([
        this.productRows('revenue DESC', withLimit),
        this.productRows('quantity DESC', withLimit),
        this.productRows('profit DESC', withLimit),

        this.rows(
          `
          SELECT c.uuid::text                       AS category_uuid,
                 coalesce(c.name, 'Sin categoría')  AS category_name,
                 coalesce(sum(i.quantity), 0)       AS quantity,
                 coalesce(sum(i.total - i.tax_amount), 0) AS revenue,
                 coalesce(sum(i.total - i.tax_amount
                              - i.quantity * coalesce(i.cost_price_snapshot, 0)), 0) AS profit
            FROM sale_items i
            JOIN sales s             ON s.id  = i.sale_id
            JOIN product_variants pv ON pv.id = i.product_variant_id
            JOIN products p          ON p.id  = pv.product_id
            LEFT JOIN categories c   ON c.id  = p.category_id
           WHERE ${where}
           GROUP BY c.id, c.uuid, c.name
           ORDER BY revenue DESC
          `,
          params,
        ),

        // Lo que no se movió. Es la pregunta que nadie hace y la que libera
        // capital: mercadería activa que no salió ni una vez en el período.
        this.rows(
          `
          SELECT count(*) AS n
            FROM product_variants pv
           WHERE pv.store_id = $1
             AND pv.deleted_at IS NULL
             AND pv.status = 'ACTIVE'
             AND NOT EXISTS (
               SELECT 1
                 FROM sale_items i
                 JOIN sales s ON s.id = i.sale_id
                WHERE i.product_variant_id = pv.id
                  AND ${where}
             )
          `,
          params,
        ),
      ]);

    return {
      period: this.period(ctx),
      topByRevenue: byRevenue,
      topByQuantity: byQuantity,
      topByProfit: byProfit,
      byCategory: byCategory.map((r) => ({
        categoryUuid: r.category_uuid,
        categoryName: r.category_name as string,
        quantity: Number(r.quantity),
        revenue: Number(r.revenue),
        profit: Number(r.profit),
      })),
      unsoldVariants: Number(unsold[0]?.n ?? 0),
    };
  }

  /**
   * El ranking de productos, con el orden inyectado.
   *
   * El `ORDER BY` **no viene del cliente**: son tres constantes de este archivo
   * y el tipo del parámetro no admite otra cosa. Los valores del filtro sí van
   * parametrizados.
   */
  private async productRows(
    order: 'revenue DESC' | 'quantity DESC' | 'profit DESC',
    params: unknown[],
  ): Promise<StoreProductRow[]> {
    const rows = await this.rows(
      `
      SELECT pv.uuid::text                              AS variant_uuid,
             p.name                                     AS product_name,
             pv.name                                    AS variant_name,
             pv.sku                                     AS sku,
             c.name                                     AS category_name,
             coalesce(sum(i.quantity), 0)               AS quantity,
             coalesce(sum(i.total - i.tax_amount), 0)   AS revenue,
             coalesce(sum(i.quantity * coalesce(i.cost_price_snapshot, 0)), 0) AS cost,
             coalesce(sum(i.total - i.tax_amount
                          - i.quantity * coalesce(i.cost_price_snapshot, 0)), 0) AS profit,
             count(DISTINCT s.id)                       AS sale_count
        FROM sale_items i
        JOIN sales s             ON s.id  = i.sale_id
        JOIN product_variants pv ON pv.id = i.product_variant_id
        JOIN products p          ON p.id  = pv.product_id
        LEFT JOIN categories c   ON c.id  = p.category_id
       WHERE ${StoreReportsService.SALES_WHERE}
       GROUP BY pv.id, pv.uuid, p.name, pv.name, pv.sku, c.name
       ORDER BY ${order}
       LIMIT $6
      `,
      params,
    );

    return rows.map((r) => {
      const revenue = Number(r.revenue);
      const profit = Number(r.profit);
      return {
        variantUuid: r.variant_uuid as string,
        productName: r.product_name as string,
        variantName: r.variant_name,
        sku: r.sku as string,
        categoryName: r.category_name,
        quantity: Number(r.quantity),
        revenue,
        cost: Number(r.cost),
        profit,
        margin: revenue ? (profit / revenue) * 100 : 0,
        saleCount: Number(r.sale_count),
      };
    });
  }

  // ─── Existencias ──────────────────────────────────────────────────────────

  /**
   * Existencias: la foto de hoy.
   *
   * No hay histórico de saldos por fecha en el modelo, así que este reporte no
   * acepta rango. Pedirle "el valor del inventario a fin de junio" sería
   * inventarlo.
   */
  async inventory(
    scope: TenantScope,
    args: StoreInventoryReportArgs,
  ): Promise<StoreInventoryReport> {
    const ctx = await this.context(scope, {
      storeUuid: args.storeUuid,
      branchUuid: args.branchUuid,
    });

    const scopeParams = [ctx.storeId, ctx.branchId];
    const staleParams = [...scopeParams, ctx.timezone, args.staleDays];

    const [totals, low, stale, staleCount] = await Promise.all([
      this.rows(
        `
        SELECT coalesce(sum(b.quantity * b.average_cost), 0) AS at_cost,
               coalesce(sum(b.quantity * pv.base_price), 0)  AS at_retail,
               coalesce(sum(b.quantity), 0)                  AS units,
               count(*)                                      AS variant_count,
               count(*) FILTER (WHERE b.quantity <= 0)       AS out_of_stock,
               count(*) FILTER (
                 WHERE b.quantity > 0
                   AND GREATEST(b.minimum_stock, b.reorder_point) > 0
                   AND b.quantity <= GREATEST(b.minimum_stock, b.reorder_point)
               )                                             AS low_stock
          FROM inventory_balances b
          JOIN product_variants pv ON pv.id = b.product_variant_id
                                  AND pv.deleted_at IS NULL
         WHERE b.store_id = $1
           AND ($2::bigint IS NULL OR b.store_branch_id = $2::bigint)
        `,
        scopeParams,
      ),

      // Lo que hay que reponer, y primero lo que está más por debajo del
      // mínimo: "quedan 2 de 20" urge más que "quedan 9 de 10".
      this.stockRows({
        extraWhere: `AND GREATEST(b.minimum_stock, b.reorder_point) > 0
                     AND b.quantity <= GREATEST(b.minimum_stock, b.reorder_point)`,
        order: `(b.quantity - GREATEST(b.minimum_stock, b.reorder_point)) ASC`,
        limitRef: '$4',
        params: [...scopeParams, ctx.timezone, args.limit],
      }),

      // Lo que no rota, y primero lo que más plata tiene parada.
      this.stockRows({
        extraWhere: `AND b.quantity > 0
                     AND (m.last_out IS NULL
                          OR (m.last_out AT TIME ZONE $3)::date
                             < (CURRENT_TIMESTAMP AT TIME ZONE $3)::date - $4::int)`,
        order: `(b.quantity * b.average_cost) DESC`,
        limitRef: '$5',
        params: [...staleParams, args.limit],
      }),

      this.rows(
        `
        SELECT count(*) AS n
          FROM inventory_balances b
          JOIN product_variants pv ON pv.id = b.product_variant_id
                                  AND pv.deleted_at IS NULL
          LEFT JOIN LATERAL (
            SELECT max(im.created_at) AS last_out
              FROM inventory_movements im
             WHERE im.product_variant_id = b.product_variant_id
               AND im.store_branch_id    = b.store_branch_id
               AND im.movement_type      = 'SALE_OUT'
          ) m ON true
         WHERE b.store_id = $1
           AND ($2::bigint IS NULL OR b.store_branch_id = $2::bigint)
           AND b.quantity > 0
           AND (m.last_out IS NULL
                OR (m.last_out AT TIME ZONE $3)::date
                   < (CURRENT_TIMESTAMP AT TIME ZONE $3)::date - $4::int)
        `,
        staleParams,
      ),
    ]);

    const row = totals[0];

    return {
      timezone: ctx.timezone,
      currencyCode: ctx.currencyCode,
      branchName: ctx.branchName,
      stockValueAtCost: Number(row.at_cost),
      stockValueAtRetail: Number(row.at_retail),
      totalUnits: Number(row.units),
      variantCount: Number(row.variant_count),
      outOfStockCount: Number(row.out_of_stock),
      lowStockCount: Number(row.low_stock),
      lowStock: low,
      stale,
      staleCount: Number(staleCount[0]?.n ?? 0),
      staleDays: args.staleDays,
      generatedAt: new Date(),
    };
  }

  /**
   * Filas de existencias con su última salida.
   *
   * `limitRef` viene con la consulta y no con la petición: las dos listas usan
   * distinto número de parámetros y el marcador del `LIMIT` cambia con ellas.
   * Postgres exige que **todos** los parámetros enviados se referencien.
   */
  private async stockRows(options: {
    extraWhere: string;
    order: string;
    limitRef: string;
    params: unknown[];
  }): Promise<StoreStockRow[]> {
    const rows = await this.rows(
      `
      SELECT pv.uuid::text     AS variant_uuid,
             p.name            AS product_name,
             pv.name           AS variant_name,
             pv.sku            AS sku,
             br.name           AS branch_name,
             b.quantity        AS quantity,
             b.minimum_stock   AS minimum_stock,
             b.reorder_point   AS reorder_point,
             b.average_cost    AS average_cost,
             CASE WHEN m.last_out IS NULL THEN NULL
                  ELSE (CURRENT_TIMESTAMP AT TIME ZONE $3)::date
                       - (m.last_out AT TIME ZONE $3)::date
             END               AS days_without_movement
        FROM inventory_balances b
        JOIN product_variants pv ON pv.id = b.product_variant_id
                                AND pv.deleted_at IS NULL
        JOIN products p          ON p.id  = pv.product_id
        JOIN store_branches br   ON br.id = b.store_branch_id
        LEFT JOIN LATERAL (
          SELECT max(im.created_at) AS last_out
            FROM inventory_movements im
           WHERE im.product_variant_id = b.product_variant_id
             AND im.store_branch_id    = b.store_branch_id
             AND im.movement_type      = 'SALE_OUT'
        ) m ON true
       WHERE b.store_id = $1
         AND ($2::bigint IS NULL OR b.store_branch_id = $2::bigint)
         ${options.extraWhere}
       ORDER BY ${options.order}
       LIMIT ${options.limitRef}
      `,
      options.params,
    );

    return rows.map((r) => ({
      variantUuid: r.variant_uuid as string,
      productName: r.product_name as string,
      variantName: r.variant_name,
      sku: r.sku as string,
      branchName: r.branch_name as string,
      quantity: Number(r.quantity),
      minimumStock: Number(r.minimum_stock),
      reorderPoint: Number(r.reorder_point),
      averageCost: Number(r.average_cost),
      daysWithoutMovement:
        r.days_without_movement === null
          ? null
          : Number(r.days_without_movement),
    }));
  }

  // ─── Fiado ────────────────────────────────────────────────────────────────

  /**
   * Cuentas por cobrar.
   *
   * **El saldo no se filtra por sucursal, y es deliberado.** La cuenta de
   * crédito es de la tienda: verla por sucursal permitiría multiplicar el
   * límite fiando en cada local, que es justo el caso que el modelo evita
   * (docs/store-credit.md, sección 2). La sucursal sí acota lo fiado y lo
   * abonado del período, que son movimientos y sí ocurrieron en un local.
   */
  async credit(
    scope: TenantScope,
    args: StoreCreditReportArgs,
  ): Promise<StoreCreditReport> {
    const ctx = await this.context(scope, args);
    const today = this.today(ctx.timezone);

    // La antigüedad sale de la fecha esperada más vieja de la cuenta mientras
    // esta siga debiendo. **No es imputación cargo a cargo**: el modelo guarda
    // el saldo de la cuenta, no qué cargo quedó sin pagar. Es la regla acordada
    // —"morosos cuando la fecha esperada ya pasó"— y conviene que se sepa.
    const ACCOUNTS = `
      WITH cuentas AS (
        SELECT a.id,
               a.customer_id,
               a.current_balance,
               a.credit_limit,
               (SELECT min(t.due_date)
                  FROM customer_credit_transactions t
                 WHERE t.credit_account_id = a.id
                   AND t.transaction_type = 'CHARGE'
                   AND t.due_date IS NOT NULL)         AS oldest_due,
               (SELECT max(t.created_at)
                  FROM customer_credit_transactions t
                 WHERE t.credit_account_id = a.id
                   AND t.transaction_type = 'PAYMENT') AS last_payment
          FROM customer_credit_accounts a
         WHERE a.store_id = $1
           AND a.current_balance > 0
      )`;

    const [totals, aging, debtors, flows] = await Promise.all([
      this.rows(
        `
        ${ACCOUNTS}
        SELECT coalesce(sum(current_balance), 0) AS balance,
               coalesce(sum(credit_limit), 0)    AS credit_limit,
               count(*)                          AS debtors,
               coalesce(sum(current_balance) FILTER (WHERE oldest_due < $2::date), 0) AS overdue_balance,
               count(*) FILTER (WHERE oldest_due < $2::date)                          AS overdue_count
          FROM cuentas
        `,
        [ctx.storeId, today],
      ),

      this.rows(
        `
        ${ACCOUNTS}
        SELECT CASE
                 WHEN oldest_due IS NULL          THEN 'SIN_FECHA'
                 WHEN oldest_due >= $2::date      THEN 'AL_DIA'
                 WHEN $2::date - oldest_due <= 30 THEN 'D1_30'
                 WHEN $2::date - oldest_due <= 60 THEN 'D31_60'
                 WHEN $2::date - oldest_due <= 90 THEN 'D61_90'
                 ELSE                                  'D90_MAS'
               END                               AS bucket,
               coalesce(sum(current_balance), 0) AS amount,
               count(*)                          AS n
          FROM cuentas
         GROUP BY 1
         ORDER BY 1
        `,
        [ctx.storeId, today],
      ),

      this.rows<{
        customer_uuid: string;
        name: string;
        phone: string | null;
        identity_document: string | null;
        balance: string;
        credit_limit: string;
        oldest_due: string | null;
        last_payment: Date | null;
        days_overdue: string;
      }>(
        `
        ${ACCOUNTS}
        SELECT cu.uuid::text AS customer_uuid,
               coalesce(NULLIF(cu.business_name, ''),
                        NULLIF(btrim(concat_ws(' ', cu.firstname, cu.lastname)), ''),
                        'Sin nombre')                    AS name,
               cu.phone                                  AS phone,
               cu.identity_document                      AS identity_document,
               c.current_balance                         AS balance,
               c.credit_limit                            AS credit_limit,
               to_char(c.oldest_due, 'YYYY-MM-DD')       AS oldest_due,
               c.last_payment                            AS last_payment,
               GREATEST(coalesce($2::date - c.oldest_due, 0), 0) AS days_overdue
          FROM cuentas c
          JOIN customers cu ON cu.id = c.customer_id
         ORDER BY c.current_balance DESC
         LIMIT $3
        `,
        [ctx.storeId, today, args.limit],
      ),

      this.creditFlows(ctx),
    ]);

    const row = totals[0];

    const topDebtors: StoreDebtorRow[] = debtors.map((r) => {
      const balance = Number(r.balance);
      const creditLimit = Number(r.credit_limit);
      return {
        customerUuid: r.customer_uuid,
        name: r.name,
        phone: r.phone,
        identityDocument: r.identity_document,
        balance,
        creditLimit,
        available: Math.max(creditLimit - balance, 0),
        // `oldest_due` viene como texto `YYYY-MM-DD` a propósito: un `date`
        // reconstruido en el huso del servidor se corre un día.
        oldestDueDate: r.oldest_due
          ? new Date(`${r.oldest_due}T00:00:00Z`)
          : null,
        daysOverdue: Number(r.days_overdue),
        lastPaymentAt: r.last_payment,
      };
    });

    return {
      period: this.period(ctx),
      balance: Number(row.balance),
      debtorCount: Number(row.debtors),
      overdueBalance: Number(row.overdue_balance),
      overdueCount: Number(row.overdue_count),
      creditLimit: Number(row.credit_limit),
      credited: flows.charges,
      creditPayments: flows.payments,
      aging: aging.map((r) => ({
        bucket: r.bucket as string,
        amount: Number(r.amount),
        customerCount: Number(r.n),
      })),
      topDebtors,
    };
  }

  // ─── Caja ─────────────────────────────────────────────────────────────────

  /**
   * Arqueos del período.
   *
   * La sesión cuenta como del día en que **abrió**: un turno que empieza a las
   * seis de la tarde y cierra a la una de la mañana es una sola jornada, y
   * partirla en dos no describe ningún turno real. Ver docs/cash-register.md.
   */
  async cash(
    scope: TenantScope,
    args: StoreReportArgs,
  ): Promise<StoreCashReport> {
    const ctx = await this.context(scope, args);
    const params = this.baseParams(ctx);

    const SESSION_WHERE = `
          cr.store_id = $1
      AND ($2::bigint IS NULL OR cr.store_branch_id = $2::bigint)
      AND (cs.opened_at AT TIME ZONE $3)::date BETWEEN $4::date AND $5::date`;

    const [totals, sessions, byCashier] = await Promise.all([
      // Las diferencias **sí se suman**; el fondo inicial y el efectivo contado
      // no, porque los billetes con que abre un turno son los que dejó el
      // anterior y sumarlos inventa dinero. Ver docs/cash-register.md § 4.
      this.rows(
        `
        SELECT count(*)                                                                       AS n,
               count(*) FILTER (WHERE cs.status = 'OPEN')                                     AS open_count,
               coalesce(sum(cs.difference_amount), 0)                                         AS total_difference,
               coalesce(sum(cs.difference_amount) FILTER (WHERE cs.difference_amount < 0), 0) AS shortage,
               coalesce(sum(cs.difference_amount) FILTER (WHERE cs.difference_amount > 0), 0) AS overage,
               count(*) FILTER (WHERE cs.difference_amount IS NOT NULL
                                  AND cs.difference_amount <> 0)                              AS with_difference
          FROM cash_register_sessions cs
          JOIN cash_registers cr ON cr.id = cs.cash_register_id
         WHERE ${SESSION_WHERE}
        `,
        params,
      ),

      this.rows<{
        session_uuid: string;
        register_name: string;
        branch_name: string;
        opened_by_name: string;
        closed_by_name: string | null;
        status: string;
        opened_at: Date;
        closed_at: Date | null;
        opening_amount: string;
        expected_amount: string | null;
        counted_amount: string | null;
        difference_amount: string | null;
        closing_notes: string | null;
      }>(
        `
        SELECT cs.uuid::text        AS session_uuid,
               cr.name              AS register_name,
               br.name              AS branch_name,
               coalesce(NULLIF(btrim(concat_ws(' ', uo.firstname, uo.lastname)), ''),
                        uo.email)   AS opened_by_name,
               coalesce(NULLIF(btrim(concat_ws(' ', uc.firstname, uc.lastname)), ''),
                        uc.email)   AS closed_by_name,
               cs.status::text      AS status,
               cs.opened_at         AS opened_at,
               cs.closed_at         AS closed_at,
               cs.opening_amount    AS opening_amount,
               cs.expected_amount   AS expected_amount,
               cs.counted_amount    AS counted_amount,
               cs.difference_amount AS difference_amount,
               cs.closing_notes     AS closing_notes
          FROM cash_register_sessions cs
          JOIN cash_registers cr ON cr.id = cs.cash_register_id
          JOIN store_branches br ON br.id = cr.store_branch_id
          JOIN users uo          ON uo.id = cs.opened_by
          LEFT JOIN users uc     ON uc.id = cs.closed_by
         WHERE ${SESSION_WHERE}
         ORDER BY cs.opened_at DESC
         LIMIT ${MAX_SESSIONS}
        `,
        params,
      ),

      this.rows(
        `
        SELECT u.uuid::text AS user_uuid,
               coalesce(NULLIF(btrim(concat_ws(' ', u.firstname, u.lastname)), ''),
                        u.email)                                                              AS name,
               count(*)                                                                       AS n,
               coalesce(sum(cs.difference_amount), 0)                                         AS difference,
               coalesce(sum(cs.difference_amount) FILTER (WHERE cs.difference_amount < 0), 0) AS shortage,
               coalesce(sum(cs.difference_amount) FILTER (WHERE cs.difference_amount > 0), 0) AS overage
          FROM cash_register_sessions cs
          JOIN cash_registers cr ON cr.id = cs.cash_register_id
          JOIN users u           ON u.id  = cs.opened_by
         WHERE ${SESSION_WHERE}
         GROUP BY u.id, u.uuid, u.firstname, u.lastname, u.email
         ORDER BY difference ASC
        `,
        params,
      ),
    ]);

    const row = totals[0];

    const sessionRows: StoreCashSessionRow[] = sessions.map((r) => ({
      sessionUuid: r.session_uuid,
      registerName: r.register_name,
      branchName: r.branch_name,
      openedByName: r.opened_by_name,
      closedByName: r.closed_by_name,
      status: r.status as CashSessionStatus,
      // `timestamptz` ya llega como `Date` del driver: no hay que reconstruirlo.
      openedAt: r.opened_at,
      closedAt: r.closed_at,
      openingAmount: Number(r.opening_amount),
      expectedAmount:
        r.expected_amount === null ? null : Number(r.expected_amount),
      countedAmount:
        r.counted_amount === null ? null : Number(r.counted_amount),
      differenceAmount:
        r.difference_amount === null ? null : Number(r.difference_amount),
      closingNotes: r.closing_notes,
    }));

    const cashierRows: StoreCashierRow[] = byCashier.map((r) => ({
      userUuid: r.user_uuid as string,
      name: r.name as string,
      sessionCount: Number(r.n),
      difference: Number(r.difference),
      shortage: Number(r.shortage),
      overage: Number(r.overage),
    }));

    return {
      period: this.period(ctx),
      sessionCount: Number(row.n),
      openCount: Number(row.open_count),
      totalDifference: Number(row.total_difference),
      totalShortage: Number(row.shortage),
      totalOverage: Number(row.overage),
      sessionsWithDifference: Number(row.with_difference),
      sessionPerUser: ctx.sessionPerUser,
      sessions: sessionRows,
      byCashier: cashierRows,
    };
  }

  // ─── Gastos y compras ─────────────────────────────────────────────────────

  async expenses(
    scope: TenantScope,
    args: StoreReportTopArgs,
  ): Promise<StoreExpensesReport> {
    const ctx = await this.context(scope, args);
    const params = this.dateParams(ctx);
    const withLimit = [...params, args.limit];

    const [expenseTotals, purchases, byCategory, bySupplier] =
      await Promise.all([
        this.expenseTotals(ctx),

        this.rows(
          `
          SELECT coalesce(sum(p.total), 0)                 AS total,
                 coalesce(sum(p.paid_total), 0)            AS paid,
                 coalesce(sum(p.total - p.paid_total - p.withheld_amount), 0)  AS outstanding,
                 count(*)                                  AS n
            FROM purchases p
           WHERE p.store_id = $1
             AND ($2::bigint IS NULL OR p.store_branch_id = $2::bigint)
             AND p.status NOT IN ${NOT_COMMITTED}
             AND p.purchase_date BETWEEN $3::date AND $4::date
          `,
          params,
        ),

        this.rows(
          `
          SELECT ec.uuid::text                       AS category_uuid,
                 coalesce(ec.name, 'Sin categoría')  AS category_name,
                 coalesce(sum(ei.total), 0)          AS amount,
                 count(DISTINCT e.id)                AS n
            FROM expense_items ei
            JOIN expenses e ON e.id = ei.expense_id
            LEFT JOIN expense_categories ec ON ec.id = ei.expense_category_id
           WHERE e.store_id = $1
             AND ($2::bigint IS NULL OR e.store_branch_id = $2::bigint)
             AND e.deleted_at IS NULL
             AND e.status NOT IN ${NOT_COMMITTED}
             AND e.expense_date BETWEEN $3::date AND $4::date
           GROUP BY ec.id, ec.uuid, ec.name
           ORDER BY amount DESC
          `,
          params,
        ),

        this.rows(
          `
          SELECT sup.uuid::text AS supplier_uuid,
                 coalesce(NULLIF(sup.business_name, ''),
                          NULLIF(btrim(concat_ws(' ', sup.firstname, sup.lastname)), ''),
                          'Sin nombre')                    AS name,
                 coalesce(sum(p.total), 0)                 AS purchased,
                 coalesce(sum(p.paid_total), 0)            AS paid,
                 coalesce(sum(p.total - p.paid_total - p.withheld_amount), 0)  AS outstanding,
                 count(*)                                  AS n
            FROM purchases p
            JOIN suppliers sup ON sup.id = p.supplier_id
           WHERE p.store_id = $1
             AND ($2::bigint IS NULL OR p.store_branch_id = $2::bigint)
             AND p.status NOT IN ${NOT_COMMITTED}
             AND p.purchase_date BETWEEN $3::date AND $4::date
           GROUP BY sup.id, sup.uuid, sup.business_name, sup.firstname, sup.lastname
           ORDER BY purchased DESC
           LIMIT $5
          `,
          withLimit,
        ),
      ]);

    const purchase = purchases[0];

    return {
      period: this.period(ctx),
      expenseTotal: expenseTotals.total,
      expensePaid: expenseTotals.paid,
      expenseOutstanding: expenseTotals.outstanding,
      expenseCount: expenseTotals.count,
      purchaseTotal: Number(purchase.total),
      purchasePaid: Number(purchase.paid),
      purchaseOutstanding: Number(purchase.outstanding),
      purchaseCount: Number(purchase.n),
      byCategory: byCategory.map((r) => ({
        categoryUuid: r.category_uuid,
        categoryName: r.category_name as string,
        amount: Number(r.amount),
        count: Number(r.n),
      })),
      bySupplier: bySupplier.map((r) => ({
        supplierUuid: r.supplier_uuid as string,
        name: r.name as string,
        purchased: Number(r.purchased),
        paid: Number(r.paid),
        outstanding: Number(r.outstanding),
        purchaseCount: Number(r.n),
      })),
    };
  }

  // ─── Evolución ────────────────────────────────────────────────────────────

  async trend(
    scope: TenantScope,
    args: StoreSalesTrendArgs,
  ): Promise<StoreSalesTrend> {
    // La serie mensual no usa el rango: lo calcula ella con `generate_series`.
    // Pasa por `context` igualmente para resolver la zona y la sucursal.
    const ctx = await this.context(scope, {
      storeUuid: args.storeUuid,
      branchUuid: args.branchUuid,
    });

    const rows = await this.rows(
      `
      WITH meses AS (
        SELECT generate_series(
          date_trunc('month', (CURRENT_TIMESTAMP AT TIME ZONE $3))
            - make_interval(months => $4::int - 1),
          date_trunc('month', (CURRENT_TIMESTAMP AT TIME ZONE $3)),
          '1 month'
        )::date AS mes
      ),
      ventas AS (
        SELECT date_trunc('month',
                 (COALESCE(s.completed_at, s.created_at) AT TIME ZONE $3))::date AS mes,
               sum(s.total)         AS sold,
               sum(s.paid_total)    AS paid,
               sum(s.credit_amount) AS credited,
               count(*)             AS n
          FROM sales s
         WHERE s.store_id = $1
           AND ($2::bigint IS NULL OR s.store_branch_id = $2::bigint)
           AND s.status NOT IN ${NOT_A_SALE}
         GROUP BY 1
      ),
      utilidad AS (
        SELECT date_trunc('month',
                 (COALESCE(s.completed_at, s.created_at) AT TIME ZONE $3))::date AS mes,
               sum(i.total - i.tax_amount
                   - i.quantity * coalesce(i.cost_price_snapshot, 0)) AS profit
          FROM sale_items i
          JOIN sales s ON s.id = i.sale_id
         WHERE s.store_id = $1
           AND ($2::bigint IS NULL OR s.store_branch_id = $2::bigint)
           AND s.status NOT IN ${NOT_A_SALE}
         GROUP BY 1
      ),
      abonos AS (
        SELECT date_trunc('month', (t.created_at AT TIME ZONE $3))::date AS mes,
               sum(t.amount) AS amount
          FROM customer_credit_transactions t
          JOIN customer_credit_accounts a ON a.id = t.credit_account_id
         WHERE a.store_id = $1
           AND ($2::bigint IS NULL OR t.store_branch_id = $2::bigint)
           AND t.transaction_type = 'PAYMENT'
         GROUP BY 1
      ),
      devoluciones AS (
        SELECT date_trunc('month', (r.created_at AT TIME ZONE $3))::date AS mes,
               sum(r.total) AS amount
          FROM sale_returns r
         WHERE r.store_id = $1
           AND ($2::bigint IS NULL OR r.store_branch_id = $2::bigint)
           AND r.status <> 'CANCELLED'
         GROUP BY 1
      ),
      gastos AS (
        SELECT date_trunc('month', e.expense_date)::date AS mes,
               sum(e.total) AS amount
          FROM expenses e
         WHERE e.store_id = $1
           AND ($2::bigint IS NULL OR e.store_branch_id = $2::bigint)
           AND e.deleted_at IS NULL
           AND e.status NOT IN ${NOT_COMMITTED}
         GROUP BY 1
      )
      SELECT to_char(m.mes, 'YYYY-MM')                                             AS month,
             coalesce(v.sold, 0)                                                   AS sold,
             coalesce(v.paid, 0) + coalesce(ab.amount, 0) - coalesce(dv.amount, 0) AS collected,
             coalesce(v.credited, 0)                                               AS credited,
             coalesce(u.profit, 0)                                                 AS profit,
             coalesce(g.amount, 0)                                                 AS expenses,
             coalesce(v.n, 0)                                                      AS sale_count
        FROM meses m
        LEFT JOIN ventas       v  ON v.mes  = m.mes
        LEFT JOIN utilidad     u  ON u.mes  = m.mes
        LEFT JOIN abonos       ab ON ab.mes = m.mes
        LEFT JOIN devoluciones dv ON dv.mes = m.mes
        LEFT JOIN gastos       g  ON g.mes  = m.mes
       ORDER BY m.mes
      `,
      [ctx.storeId, ctx.branchId, ctx.timezone, args.months],
    );

    return {
      timezone: ctx.timezone,
      currencyCode: ctx.currencyCode,
      branchName: ctx.branchName,
      points: rows.map((r) => ({
        month: r.month as string,
        sold: Number(r.sold),
        collected: Number(r.collected),
        credited: Number(r.credited),
        profit: Number(r.profit),
        expenses: Number(r.expenses),
        saleCount: Number(r.sale_count),
      })),
    };
  }
}
