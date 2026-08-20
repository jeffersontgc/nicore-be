import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import {
  FetchCustomerDirectoryArgs,
  FetchCustomerSalesArgs,
  FetchCustomerStatementArgs,
  FetchDebtorsArgs,
} from '../dto/fetch-customer-views.args';
import {
  AgingBucket,
  CustomerDirectoryView,
  CustomerProfile,
  CustomerRow,
  CustomerSaleRow,
  CustomerSalesView,
  CustomerStatementRow,
  CustomerStatementView,
  DebtorRow,
  DebtorsView,
} from '../models/customer-views';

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
 * Las pantallas de clientes y de cobranza.
 *
 * SQL plano, como en compras, inventario y proveedores: cada fila del
 * directorio cruza al cliente con su cuenta, sus cargos abiertos y sus compras
 * del año. Con relaciones serían cuatro viajes por cliente.
 *
 * Los agregados van en `LEFT JOIN LATERAL` y no en un `GROUP BY` único porque
 * cada uno tiene su propio filtro —los cargos sin saldar no son las compras del
 * año— y mezclarlos multiplica las filas e infla las sumas.
 *
 * **La antigüedad de la deuda se mide sobre la fecha del cargo, no sobre la de
 * vencimiento.** En el fiado de barrio la fecha de pago es opcional; midiendo
 * solo por vencimiento, la mayor parte de la cartera quedaría sin edad.
 */
@Injectable()
export class CustomerViewsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ─── Directorio ───────────────────────────────────────────────────────────

  async findDirectory(
    scope: TenantScope,
    args: FetchCustomerDirectoryArgs,
  ): Promise<CustomerDirectoryView> {
    const { page, take, search, status, type } = args;
    const skip = (page - 1) * take;

    const fromClause = `
        FROM customers c
        LEFT JOIN customer_credit_accounts acc
               ON acc.customer_id = c.id AND acc.store_id = c.store_id
        LEFT JOIN price_lists pl ON pl.id = c.price_list_id
        ${this.debtLateral()}
        ${this.salesLateral()}
        LEFT JOIN LATERAL (
          SELECT max(t.created_at) AS last_payment
            FROM customer_credit_transactions t
           WHERE t.credit_account_id = acc.id
             AND t.transaction_type = 'PAYMENT'
        ) pay ON TRUE`;

    const where = `
        c.store_id = ANY($1::bigint[])
    AND c.deleted_at IS NULL
    AND ($2::text IS NULL
         OR c.firstname          ILIKE '%' || $2 || '%'
         OR c.lastname           ILIKE '%' || $2 || '%'
         OR c.business_name      ILIKE '%' || $2 || '%'
         OR c.identity_document  ILIKE '%' || $2 || '%'
         OR c.tax_id             ILIKE '%' || $2 || '%'
         OR c.email              ILIKE '%' || $2 || '%'
         OR c.phone              ILIKE '%' || $2 || '%')
    AND ($3::text IS NULL OR c.status::text = $3)
    AND ($4::text IS NULL OR c.type::text = $4)
    AND ($5::boolean IS NOT TRUE OR c.credit_enabled)
    AND ($6::boolean IS NOT TRUE OR coalesce(acc.current_balance, 0) > 0)`;

    const params = [
      scope.effectiveStoreIds,
      search?.trim() || null,
      status ?? null,
      type ?? null,
      args.creditOnly ?? null,
      args.withDebtOnly ?? null,
    ];

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT c.uuid::text AS uuid,
             ${this.customerName('c')} AS name,
             c.type::text AS type, c.status::text AS status,
             c.identity_document, c.tax_id, c.phone, c.email,
             pl.name AS price_list_name,
             c.credit_enabled, c.created_at,
             coalesce(acc.credit_limit, 0)    AS credit_limit,
             coalesce(acc.current_balance, 0) AS balance,
             debt.overdue, debt.oldest_days,
             hist.purchase_count, hist.purchased_total, hist.last_year,
             hist.last_date,
             pay.last_payment
      ${fromClause}
       WHERE ${where}
       -- Los que deben van arriba, y entre ellos primero el que lleva más
       -- tiempo debiendo: es el orden con el que se cobra.
       ORDER BY coalesce(acc.current_balance, 0) DESC,
                debt.oldest_days DESC NULLS LAST,
                name
       LIMIT $7 OFFSET $8
      `,
      [...params, take, skip],
    );

    const [totals]: Array<Record<string, string>> = await this.dataSource.query(
      `
      SELECT count(*) AS total,
             coalesce(sum(acc.current_balance), 0) AS total_owed,
             coalesce(sum(debt.overdue), 0)        AS total_overdue,
             count(*) FILTER (WHERE c.status = 'ACTIVE')       AS active_count,
             count(*) FILTER (WHERE c.credit_enabled)          AS credit_count,
             count(*) FILTER (WHERE coalesce(acc.current_balance, 0) > 0)
               AS with_debt_count
      ${fromClause}
       WHERE ${where}
      `,
      params,
    );

    const data = rows.map((row): CustomerRow => {
      const creditLimit = num(row.credit_limit);
      const balance = num(row.balance);
      return {
        uuid: row.uuid as string,
        name: row.name as string,
        type: row.type as string,
        status: row.status as string,
        identityDocument: row.identity_document,
        taxId: row.tax_id,
        phone: row.phone,
        email: row.email,
        priceListName: row.price_list_name,
        creditEnabled: Boolean(row.credit_enabled),
        creditLimit,
        balance,
        available: Number((creditLimit - balance).toFixed(2)),
        overdue: num(row.overdue),
        oldestDebtDays: maybeNum(row.oldest_days),
        purchaseCount: num(row.purchase_count),
        purchasedTotal: num(row.purchased_total),
        purchasedLastYear: num(row.last_year),
        lastPurchaseDate: date(row.last_date),
        lastPaymentDate: date(row.last_payment),
        createdAt: new Date(row.created_at as string),
      };
    });

    return {
      ...paginate(page, take, data, Number(totals.total)),
      totalOwed: Number(totals.total_owed),
      totalOverdue: Number(totals.total_overdue),
      activeCount: Number(totals.active_count),
      withCreditCount: Number(totals.credit_count),
      withDebtCount: Number(totals.with_debt_count),
    };
  }

  // ─── Ficha ────────────────────────────────────────────────────────────────

  async findProfile(
    scope: TenantScope,
    uuid: string,
  ): Promise<CustomerProfile> {
    const [row]: Row[] = await this.dataSource.query(
      `
      SELECT c.uuid::text AS uuid,
             ${this.customerName('c')} AS name,
             c.firstname, c.lastname, c.business_name,
             c.type::text AS type, c.status::text AS status,
             c.identity_document, c.tax_id, c.email, c.phone,
             c.credit_enabled, c.notes, c.created_at,
             pl.uuid::text AS price_list_uuid, pl.name AS price_list_name,
             (acc.id IS NOT NULL)             AS has_account,
             coalesce(acc.credit_limit, 0)    AS credit_limit,
             coalesce(acc.current_balance, 0) AS balance,
             debt.overdue, debt.open_charges, debt.oldest_days, debt.next_due,
             habit.average_days_to_pay,
             hist.purchase_count, hist.purchased_total, hist.last_year,
             hist.first_date, hist.last_date,
             pay.last_payment,
             (SELECT count(*) FROM customer_addresses a
               WHERE a.customer_id = c.id) AS address_count,
             coalesce(st.allow_credit_sales, false) AS store_credit,
             coalesce(st.default_credit_limit, 0)   AS store_default_limit
        FROM customers c
        LEFT JOIN customer_credit_accounts acc
               ON acc.customer_id = c.id AND acc.store_id = c.store_id
        LEFT JOIN price_lists pl    ON pl.id = c.price_list_id
        LEFT JOIN store_settings st ON st.store_id = c.store_id
        ${this.debtLateral()}
        ${this.habitLateral()}
        ${this.salesLateral()}
        LEFT JOIN LATERAL (
          SELECT max(t.created_at) AS last_payment
            FROM customer_credit_transactions t
           WHERE t.credit_account_id = acc.id
             AND t.transaction_type = 'PAYMENT'
        ) pay ON TRUE
       WHERE c.uuid = $1
         AND c.store_id = ANY($2::bigint[])
         AND c.deleted_at IS NULL
      `,
      [uuid, scope.effectiveStoreIds],
    );

    if (!row) throw new NotFoundException(`Cliente ${uuid} no encontrado`);

    const creditLimit = num(row.credit_limit);
    const balance = num(row.balance);
    const purchaseCount = num(row.purchase_count);
    const purchasedTotal = num(row.purchased_total);

    return {
      uuid: row.uuid as string,
      name: row.name as string,
      firstname: row.firstname,
      lastname: row.lastname,
      businessName: row.business_name,
      type: row.type as string,
      status: row.status as string,
      identityDocument: row.identity_document,
      taxId: row.tax_id,
      email: row.email,
      phone: row.phone,
      priceListUuid: row.price_list_uuid,
      priceListName: row.price_list_name,
      notes: row.notes,
      createdAt: new Date(row.created_at as string),
      creditEnabled: Boolean(row.credit_enabled),
      hasCreditAccount: Boolean(row.has_account),
      creditLimit,
      balance,
      available: Number((creditLimit - balance).toFixed(2)),
      overdue: num(row.overdue),
      openChargeCount: num(row.open_charges),
      oldestDebtDays: maybeNum(row.oldest_days),
      nextDueDate: date(row.next_due),
      averageDaysToPay:
        row.average_days_to_pay === null
          ? null
          : Number(Number(row.average_days_to_pay).toFixed(1)),
      purchaseCount,
      purchasedTotal,
      purchasedLastYear: num(row.last_year),
      averageTicket:
        purchaseCount === 0
          ? 0
          : Number((purchasedTotal / purchaseCount).toFixed(2)),
      firstPurchaseDate: date(row.first_date),
      lastPurchaseDate: date(row.last_date),
      lastPaymentDate: date(row.last_payment),
      addressCount: num(row.address_count),
      storeAllowsCredit: Boolean(row.store_credit),
      storeDefaultCreditLimit: num(row.store_default_limit),
    };
  }

  // ─── Estado de cuenta ─────────────────────────────────────────────────────

  /**
   * El estado de cuenta del fiado.
   *
   * `signedAmount` lo pone el servidor: qué tipos suman y cuáles restan es una
   * regla del negocio, y repetirla en el navegador es la forma de que un día no
   * coincidan. Para el ajuste no basta con el tipo —sube o baja según el
   * caso—, así que el signo sale de comparar su `balance_after` con el del
   * movimiento anterior, que es el dato que quedó escrito.
   */
  async findStatement(
    scope: TenantScope,
    args: FetchCustomerStatementArgs,
  ): Promise<CustomerStatementView> {
    const { page, take, customerUuid, from, to } = args;
    const skip = (page - 1) * take;

    // El `lag` se calcula sobre **toda** la cuenta y se filtra después: hacerlo
    // dentro del rango daría un signo equivocado al primer ajuste de la página.
    const ledger = `
      SELECT t.*,
             t.balance_after
               - lag(t.balance_after, 1, 0::numeric)
                   OVER (PARTITION BY t.credit_account_id
                         ORDER BY t.created_at, t.id) AS delta,
             -- Lo que queda vivo de este fiado. El saldo cubre los cargos más
             -- nuevos porque los abonos van saldando de lo más viejo a lo más
             -- reciente, que es como se lleva el cuaderno.
             greatest(0, least(t.amount,
               a.current_balance - coalesce(
                 sum(t.amount) FILTER (WHERE t.transaction_type = 'CHARGE')
                   OVER (PARTITION BY t.credit_account_id
                         ORDER BY t.created_at, t.id
                         ROWS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING), 0)
             )) AS open_amount
        FROM customer_credit_transactions t
        JOIN customer_credit_accounts a ON a.id = t.credit_account_id
        JOIN customers c                ON c.id = a.customer_id
       WHERE c.uuid = $1 AND a.store_id = ANY($2::bigint[])`;

    const where = `
        ($3::date IS NULL OR t.created_at::date >= $3::date)
    AND ($4::date IS NULL OR t.created_at::date <= $4::date)
    AND ($5::boolean IS NOT TRUE
         OR (t.transaction_type = 'CHARGE' AND t.open_amount > 0))`;

    const params = [
      customerUuid,
      scope.effectiveStoreIds,
      from ?? null,
      to ?? null,
      args.openChargesOnly ?? null,
    ];

    const rows: Row[] = await this.dataSource.query(
      `
      WITH ledger AS (${ledger})
      SELECT t.uuid::text AS uuid, t.created_at,
             t.transaction_type::text AS transaction_type,
             t.amount, t.delta, t.balance_after, t.reference, t.notes,
             t.due_date,
             CASE WHEN t.due_date IS NOT NULL
                  THEN (CURRENT_DATE - t.due_date) END AS days_overdue,
             s.sale_number,
             b.name AS branch_name,
             NULLIF(btrim(concat_ws(' ', usr.firstname, usr.lastname)), '')
               AS user_name
        FROM ledger t
        LEFT JOIN sales s          ON s.id = t.sale_id
        LEFT JOIN store_branches b ON b.id = t.store_branch_id
        LEFT JOIN users usr        ON usr.id = t.created_by
       WHERE ${where}
       ORDER BY t.created_at DESC, t.id DESC
       LIMIT $6 OFFSET $7
      `,
      [...params, take, skip],
    );

    const [summary]: Array<Record<string, string | null>> =
      await this.dataSource.query(
        `
      WITH ledger AS (${ledger})
      SELECT count(*) AS total,
             coalesce(sum(t.amount) FILTER (WHERE t.transaction_type = 'CHARGE'), 0)  AS charged,
             coalesce(sum(t.amount) FILTER (WHERE t.transaction_type = 'PAYMENT'), 0) AS paid
        FROM ledger t
       WHERE ${where}
      `,
        params,
      );

    const [opening]: Array<{ balance: string | null }> =
      await this.dataSource.query(
        `
      SELECT t.balance_after AS balance
        FROM customer_credit_transactions t
        JOIN customer_credit_accounts a ON a.id = t.credit_account_id
        JOIN customers c                ON c.id = a.customer_id
       WHERE c.uuid = $1 AND a.store_id = ANY($2::bigint[])
         AND $3::date IS NOT NULL
         AND t.created_at::date < $3::date
       ORDER BY t.created_at DESC, t.id DESC
       LIMIT 1
      `,
        [customerUuid, scope.effectiveStoreIds, from ?? null],
      );

    const [current]: Array<{ balance: string | null }> =
      await this.dataSource.query(
        `SELECT a.current_balance AS balance
           FROM customer_credit_accounts a
           JOIN customers c ON c.id = a.customer_id
          WHERE c.uuid = $1 AND a.store_id = ANY($2::bigint[])`,
        [customerUuid, scope.effectiveStoreIds],
      );

    const data = rows.map((row): CustomerStatementRow => ({
      uuid: row.uuid as string,
      createdAt: new Date(row.created_at as string),
      transactionType: row.transaction_type as string,
      amount: num(row.amount),
      signedAmount: this.sign(
        row.transaction_type as string,
        num(row.amount),
        num(row.delta),
      ),
      balanceAfter: num(row.balance_after),
      reference: row.reference,
      notes: row.notes,
      saleNumber: row.sale_number,
      branchName: row.branch_name,
      createdByName: row.user_name,
      dueDate: date(row.due_date),
      daysOverdue:
        row.transaction_type === 'CHARGE' && row.days_overdue !== null
          ? Number(row.days_overdue)
          : null,
    }));

    return {
      ...paginate(page, take, data, Number(summary.total)),
      openingBalance: opening ? Number(opening.balance ?? 0) : 0,
      closingBalance: current ? Number(current.balance ?? 0) : 0,
      chargedTotal: Number(summary.charged ?? 0),
      paidTotal: Number(summary.paid ?? 0),
    };
  }

  // ─── Sus compras ──────────────────────────────────────────────────────────

  async findSales(
    scope: TenantScope,
    args: FetchCustomerSalesArgs,
  ): Promise<CustomerSalesView> {
    const { page, take, customerUuid, from, to, search } = args;
    const skip = (page - 1) * take;

    const fromClause = `
        FROM sales s
        JOIN customers c        ON c.id = s.customer_id
        LEFT JOIN store_branches b ON b.id = s.store_branch_id`;

    const where = `
        c.uuid = $1
    AND s.store_id = ANY($2::bigint[])
    AND ($3::date IS NULL OR coalesce(s.completed_at, s.created_at)::date >= $3::date)
    AND ($4::date IS NULL OR coalesce(s.completed_at, s.created_at)::date <= $4::date)
    AND ($5::boolean IS NOT TRUE OR s.credit_amount > 0)
    AND ($6::text IS NULL OR s.sale_number ILIKE '%' || $6 || '%')`;

    const params = [
      customerUuid,
      scope.effectiveStoreIds,
      from ?? null,
      to ?? null,
      args.creditOnly ?? null,
      search?.trim() || null,
    ];

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT s.uuid::text AS uuid, s.sale_number, s.status::text AS status,
             coalesce(s.completed_at, s.created_at) AS sold_at,
             b.name AS branch_name,
             s.total, s.paid_total, s.credit_amount,
             (SELECT count(*) FROM sale_items i WHERE i.sale_id = s.id)
               AS item_count,
             -- Quién vendió. Sale del vendedor asignado si lo hay, y si no
             -- del usuario que cobró: en el mostrador suelen ser el mismo, y
             -- una columna vacía no le sirve a nadie.
             coalesce(
               (SELECT NULLIF(btrim(concat_ws(' ', e.firstname, e.lastname)), '')
                  FROM sale_sellers ss
                  JOIN employees e ON e.id = ss.employee_id
                 WHERE ss.sale_id = s.id
                 ORDER BY ss.is_primary DESC, ss.id
                 LIMIT 1),
               (SELECT NULLIF(btrim(concat_ws(' ', u.firstname, u.lastname)), '')
                  FROM users u WHERE u.id = s.created_by)
             ) AS seller_name
      ${fromClause}
       WHERE ${where}
       ORDER BY sold_at DESC, s.id DESC
       LIMIT $7 OFFSET $8
      `,
      [...params, take, skip],
    );

    const [summary]: Array<Record<string, string>> =
      await this.dataSource.query(
        `
      SELECT count(*) AS total,
             coalesce(sum(s.total), 0)         AS filtered_total,
             coalesce(sum(s.credit_amount), 0) AS filtered_credit
      ${fromClause}
       WHERE ${where}
      `,
        params,
      );

    const data = rows.map((row): CustomerSaleRow => ({
      uuid: row.uuid as string,
      saleNumber: row.sale_number as string,
      status: row.status as string,
      soldAt: new Date(row.sold_at as string),
      branchName: row.branch_name,
      sellerName: row.seller_name,
      itemCount: num(row.item_count),
      total: num(row.total),
      paidTotal: num(row.paid_total),
      creditAmount: num(row.credit_amount),
    }));

    return {
      ...paginate(page, take, data, Number(summary.total)),
      filteredTotal: Number(summary.filtered_total),
      filteredCredit: Number(summary.filtered_credit),
    };
  }

  // ─── Cobranza ─────────────────────────────────────────────────────────────

  /**
   * La cartera por cobrar.
   *
   * Lee la misma cuenta que el directorio pero contesta otra pregunta —"a quién
   * le cobro hoy"— y por eso ordena distinto: primero lo vencido, después lo
   * más viejo. Un listado por nombre no sirve para salir a cobrar.
   */
  async findDebtors(
    scope: TenantScope,
    args: FetchDebtorsArgs,
  ): Promise<DebtorsView> {
    const { page, take, search } = args;
    const skip = (page - 1) * take;

    const fromClause = `
        FROM customer_credit_accounts acc
        JOIN customers c ON c.id = acc.customer_id
        ${this.debtLateral('acc')}
        LEFT JOIN LATERAL (
          SELECT max(t.created_at) AS last_payment
            FROM customer_credit_transactions t
           WHERE t.credit_account_id = acc.id
             AND t.transaction_type = 'PAYMENT'
        ) pay ON TRUE
        LEFT JOIN LATERAL (
          -- Dónde fió. Con varias sucursales dice a quién le toca cobrar; con
          -- una sola sobra, y por eso la pantalla la esconde en ese caso.
          SELECT string_agg(DISTINCT b.name, ', ') AS names
            FROM customer_credit_transactions t
            JOIN store_branches b ON b.id = t.store_branch_id
           WHERE t.credit_account_id = acc.id
             AND t.transaction_type = 'CHARGE'
        ) br ON TRUE`;

    const where = `
        acc.store_id = ANY($1::bigint[])
    AND c.deleted_at IS NULL
    AND acc.current_balance > 0
    AND ($2::text IS NULL
         OR c.firstname         ILIKE '%' || $2 || '%'
         OR c.lastname          ILIKE '%' || $2 || '%'
         OR c.business_name     ILIKE '%' || $2 || '%'
         OR c.identity_document ILIKE '%' || $2 || '%'
         OR c.phone             ILIKE '%' || $2 || '%')
    AND ($3::boolean IS NOT TRUE OR debt.overdue > 0)
    AND ($4::int IS NULL OR debt.oldest_days >= $4::int)
    AND ($5::uuid IS NULL OR EXISTS (
          SELECT 1 FROM customer_credit_transactions t
            JOIN store_branches b ON b.id = t.store_branch_id
           WHERE t.credit_account_id = acc.id
             AND t.transaction_type = 'CHARGE'
             AND b.uuid = $5::uuid))`;

    const params = [
      scope.effectiveStoreIds,
      search?.trim() || null,
      args.overdueOnly ?? null,
      args.minimumAgeDays ?? null,
      args.branchUuid ?? null,
    ];

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT c.uuid::text AS uuid,
             ${this.customerName('c')} AS name,
             c.identity_document, c.phone,
             acc.current_balance AS balance, acc.credit_limit,
             debt.overdue, debt.open_charges, debt.oldest_days, debt.next_due,
             pay.last_payment, br.names AS branch_names
      ${fromClause}
       WHERE ${where}
       ORDER BY debt.overdue DESC,
                debt.oldest_days DESC NULLS LAST,
                acc.current_balance DESC
       LIMIT $6 OFFSET $7
      `,
      [...params, take, skip],
    );

    const [totals]: Array<Record<string, string>> = await this.dataSource.query(
      `
      SELECT count(*) AS total,
             coalesce(sum(acc.current_balance), 0) AS total_owed,
             coalesce(sum(debt.overdue), 0)        AS total_overdue
      ${fromClause}
       WHERE ${where}
      `,
      params,
    );

    // El reparto por antigüedad se calcula sobre los cargos sin saldar del
    // mismo filtro, no sobre el saldo: un saldo no tiene edad, los cargos sí.
    const buckets: Array<{ label: string; amount: string; customers: string }> =
      await this.dataSource.query(
        `
      WITH deudores AS (
        SELECT acc.id, acc.current_balance
        ${fromClause}
         WHERE ${where}
      ),
      cargos AS (
        SELECT d.id AS account_id,
               t.amount,
               CURRENT_DATE - t.created_at::date AS age
          FROM deudores d
          JOIN customer_credit_transactions t ON t.credit_account_id = d.id
         WHERE t.transaction_type = 'CHARGE' AND t.balance_after > 0
      )
      SELECT tramo AS label,
             coalesce(sum(amount), 0) AS amount,
             count(DISTINCT account_id) AS customers
        FROM (
          SELECT account_id, amount,
                 CASE WHEN age <= 7   THEN 'Hasta 7 días'
                      WHEN age <= 30  THEN '8 a 30 días'
                      WHEN age <= 60  THEN '31 a 60 días'
                      WHEN age <= 90  THEN '61 a 90 días'
                      ELSE 'Más de 90 días' END AS tramo
            FROM cargos
        ) x
       GROUP BY tramo
      `,
        params,
      );

    const [collected]: Array<{ amount: string }> = await this.dataSource.query(
      `SELECT coalesce(sum(t.amount), 0) AS amount
         FROM customer_credit_transactions t
         JOIN customer_credit_accounts a ON a.id = t.credit_account_id
        WHERE a.store_id = ANY($1::bigint[])
          AND t.transaction_type = 'PAYMENT'
          AND t.created_at >= CURRENT_DATE - INTERVAL '30 days'`,
      [scope.effectiveStoreIds],
    );

    const order = [
      'Hasta 7 días',
      '8 a 30 días',
      '31 a 60 días',
      '61 a 90 días',
      'Más de 90 días',
    ];
    const aging: AgingBucket[] = order.map((label) => {
      const found = buckets.find((b) => b.label === label);
      return {
        label,
        amount: found ? Number(found.amount) : 0,
        customerCount: found ? Number(found.customers) : 0,
      };
    });

    const data = rows.map((row): DebtorRow => {
      const creditLimit = num(row.credit_limit);
      const balance = num(row.balance);
      return {
        uuid: row.uuid as string,
        name: row.name as string,
        identityDocument: row.identity_document,
        phone: row.phone,
        balance,
        creditLimit,
        available: Number((creditLimit - balance).toFixed(2)),
        overdue: num(row.overdue),
        openChargeCount: num(row.open_charges),
        oldestDebtDays: maybeNum(row.oldest_days),
        nextDueDate: date(row.next_due),
        lastPaymentDate: date(row.last_payment),
        branchNames: row.branch_names,
      };
    });

    return {
      ...paginate(page, take, data, Number(totals.total)),
      totalOwed: Number(totals.total_owed),
      totalOverdue: Number(totals.total_overdue),
      debtorCount: Number(totals.total),
      collectedLast30Days: Number(collected.amount),
      aging,
    };
  }

  // ─── Piezas compartidas ───────────────────────────────────────────────────

  /**
   * El signo del movimiento.
   *
   * El cargo sube; el pago, la devolución y la anulación bajan. El ajuste va en
   * las dos direcciones, así que se lee del salto real del saldo.
   */
  private sign(type: string, amount: number, delta: number): number {
    if (type === 'ADJUSTMENT') return Number(delta.toFixed(2));
    return type === 'CHARGE' ? amount : -amount;
  }

  private customerName(alias: string): string {
    return `coalesce(NULLIF(btrim(concat_ws(' ', ${alias}.firstname, ${alias}.lastname)), ''),
                     NULLIF(${alias}.business_name, ''),
                     'Sin nombre')`;
  }

  /**
   * Lo que debe, y desde cuándo.
   *
   * **Un cargo se considera abierto mientras su `balance_after` siga por encima
   * de cero.** No hay aplicación de abonos cargo por cargo —en el fiado de
   * barrio se abona a la cuenta, no a un fiado concreto—, así que la antigüedad
   * sale del cargo más viejo que todavía no quedó cubierto por el saldo.
   */
  private debtLateral(accountAlias = 'acc'): string {
    return `
        LEFT JOIN LATERAL (
          SELECT coalesce(sum(o.open_amount) FILTER (
                   WHERE o.due_date IS NOT NULL AND o.due_date < CURRENT_DATE
                 ), 0)                                    AS overdue,
                 count(*)                                 AS open_charges,
                 max(CURRENT_DATE - o.created_at::date)   AS oldest_days,
                 min(o.due_date) FILTER (WHERE o.due_date >= CURRENT_DATE)
                   AS next_due
            FROM (
              SELECT t.created_at, t.due_date,
                     greatest(0, least(t.amount,
                       ${accountAlias}.current_balance - coalesce((
                         SELECT sum(n.amount)
                           FROM customer_credit_transactions n
                          WHERE n.credit_account_id = t.credit_account_id
                            AND n.transaction_type = 'CHARGE'
                            AND (n.created_at, n.id) > (t.created_at, t.id)
                       ), 0))) AS open_amount
                FROM customer_credit_transactions t
               WHERE t.credit_account_id = ${accountAlias}.id
                 AND t.transaction_type = 'CHARGE'
            ) o
           WHERE o.open_amount > 0
        ) debt ON TRUE`;
  }

  /**
   * Cuánto se tarda en pagar, sobre los fiados **ya saldados**.
   *
   * Uno que lleva tres meses sin pagar todavía no tiene días de pago, y
   * contarlo como cero haría que el cliente pareciera puntualísimo justo cuando
   * no lo es. Un fiado se considera saldado cuando un abono posterior dejó el
   * saldo en el punto en que estaba antes de él.
   */
  private habitLateral(accountAlias = 'acc'): string {
    return `
        LEFT JOIN LATERAL (
          SELECT avg(cover.days) AS average_days_to_pay
            FROM customer_credit_transactions t
            JOIN LATERAL (
              SELECT min(p.created_at::date - t.created_at::date) AS days
                FROM customer_credit_transactions p
               WHERE p.credit_account_id = t.credit_account_id
                 AND p.transaction_type = 'PAYMENT'
                 AND p.created_at > t.created_at
                 AND p.balance_after <= t.balance_after - t.amount
            ) cover ON cover.days IS NOT NULL
           WHERE t.credit_account_id = ${accountAlias}.id
             AND t.transaction_type = 'CHARGE'
        ) habit ON TRUE`;
  }

  /** Sus compras: cuántas, cuánto y cuándo. */
  private salesLateral(): string {
    return `
        LEFT JOIN LATERAL (
          SELECT count(*)                     AS purchase_count,
                 coalesce(sum(s.total), 0)    AS purchased_total,
                 coalesce(sum(CASE WHEN coalesce(s.completed_at, s.created_at)
                                     >= CURRENT_DATE - INTERVAL '1 year'
                                   THEN s.total ELSE 0 END), 0) AS last_year,
                 min(coalesce(s.completed_at, s.created_at)) AS first_date,
                 max(coalesce(s.completed_at, s.created_at)) AS last_date
            FROM sales s
           WHERE s.customer_id = c.id AND s.status <> 'CANCELLED'
        ) hist ON TRUE`;
  }
}
