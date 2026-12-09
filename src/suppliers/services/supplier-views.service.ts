import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { FiscalRegime } from '../../utils/enums';
import {
  FetchSupplierDirectoryArgs,
  FetchSupplierProductsArgs,
  FetchSupplierStatementArgs,
} from '../dto/fetch-supplier-views.args';
import {
  SupplierAddressRow,
  SupplierContactRow,
  SupplierDirectoryView,
  SupplierProductRow,
  SupplierProductsView,
  SupplierProfile,
  SupplierRow,
  SupplierStatementRow,
  SupplierStatementView,
} from '../models/supplier-views';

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
 * Las pantallas de proveedores.
 *
 * SQL plano, como en compras y en inventario, y por la misma razón: cada fila
 * del directorio cruza el proveedor con sus facturas, sus compras del año, sus
 * productos y su contacto principal. Con relaciones serían cinco viajes por
 * proveedor y una lista de treinta traería ciento cincuenta consultas.
 *
 * Los agregados van en `LEFT JOIN LATERAL` en vez de en un `GROUP BY` gigante:
 * cada uno tiene su propio filtro —las facturas abiertas no son las mismas que
 * las compras del año— y mezclarlos en un solo `GROUP BY` multiplica las filas
 * y las sumas salen infladas.
 */
@Injectable()
export class SupplierViewsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ─── Directorio ───────────────────────────────────────────────────────────

  async findDirectory(
    scope: TenantScope,
    args: FetchSupplierDirectoryArgs,
  ): Promise<SupplierDirectoryView> {
    const { page, take, search, status, type } = args;
    const skip = (page - 1) * take;

    const fromClause = `
        FROM suppliers sup
        ${this.debtLateral()}
        ${this.historyLateral()}
        LEFT JOIN LATERAL (
          SELECT count(*) AS product_count
            FROM supplier_products sp
           WHERE sp.supplier_id = sup.id AND sp.is_active
        ) prod ON TRUE
        LEFT JOIN LATERAL (
          SELECT NULLIF(btrim(concat_ws(' ', c.firstname, c.lastname)), '') AS name,
                 c.phone
            FROM supplier_contacts c
           WHERE c.supplier_id = sup.id
           ORDER BY c.is_primary DESC, c.id
           LIMIT 1
        ) contact ON TRUE`;

    const where = `
        sup.store_id = ANY($1::bigint[])
    AND sup.deleted_at IS NULL
    AND ($2::text IS NULL
         OR sup.business_name ILIKE '%' || $2 || '%'
         OR sup.firstname     ILIKE '%' || $2 || '%'
         OR sup.lastname      ILIKE '%' || $2 || '%'
         OR sup.supplier_code ILIKE '%' || $2 || '%'
         OR sup.tax_id        ILIKE '%' || $2 || '%'
         OR sup.email         ILIKE '%' || $2 || '%'
         OR sup.phone         ILIKE '%' || $2 || '%')
    AND ($3::text IS NULL OR sup.status::text = $3)
    AND ($4::text IS NULL OR sup.type::text = $4)
    AND ($5::boolean IS NOT TRUE OR debt.balance > 0)
    AND ($6::boolean IS NOT TRUE OR debt.overdue > 0)`;

    const params = [
      scope.effectiveStoreIds,
      search?.trim() || null,
      status ?? null,
      type ?? null,
      args.withDebtOnly ?? null,
      args.overdueOnly ?? null,
    ];

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT sup.uuid::text AS uuid,
             ${this.supplierName('sup')} AS name,
             sup.supplier_code, sup.type::text AS type, sup.status::text AS status,
             sup.tax_id, sup.fiscal_regime::text AS fiscal_regime, sup.phone, sup.email,
             sup.ir_withholding_code, sup.is_ir_withholding_exempt,
             sup.payment_terms_days, sup.credit_limit,
             debt.balance, debt.overdue, debt.open_invoices, debt.worst_days,
             hist.last_date, hist.purchase_count, hist.last_year,
             prod.product_count,
             contact.name AS contact_name, contact.phone AS contact_phone
      ${fromClause}
       WHERE ${where}
       -- Lo vencido manda: quien tiene una factura de hace un mes es lo primero
       -- que hay que ver al abrir la pantalla.
       ORDER BY debt.overdue DESC, debt.balance DESC, name
       LIMIT $7 OFFSET $8
      `,
      [...params, take, skip],
    );

    const [totals]: Array<Record<string, string>> = await this.dataSource.query(
      `
      SELECT count(*) AS total,
             coalesce(sum(debt.balance), 0) AS total_owed,
             coalesce(sum(debt.overdue), 0) AS total_overdue,
             count(*) FILTER (WHERE sup.status = 'ACTIVE') AS active_count,
             count(*) FILTER (WHERE debt.balance > 0)      AS with_debt_count
      ${fromClause}
       WHERE ${where}
      `,
      params,
    );

    const data = rows.map((row): SupplierRow => ({
      uuid: row.uuid as string,
      name: row.name as string,
      supplierCode: row.supplier_code,
      type: row.type as string,
      status: row.status as string,
      taxId: row.tax_id,
      fiscalRegime: (row.fiscal_regime as FiscalRegime | null) ?? null,
      irWithholdingCode: row.ir_withholding_code ?? null,
      isIrWithholdingExempt: Boolean(row.is_ir_withholding_exempt),
      phone: row.phone,
      email: row.email,
      paymentTermsDays: num(row.payment_terms_days),
      creditLimit: num(row.credit_limit),
      balance: num(row.balance),
      overdue: num(row.overdue),
      openInvoiceCount: num(row.open_invoices),
      worstDaysOverdue: maybeNum(row.worst_days),
      lastPurchaseDate: date(row.last_date),
      purchaseCount: num(row.purchase_count),
      purchasedLastYear: num(row.last_year),
      productCount: num(row.product_count),
      primaryContact: row.contact_name,
      primaryContactPhone: row.contact_phone,
    }));

    return {
      ...paginate(page, take, data, Number(totals.total)),
      totalOwed: Number(totals.total_owed),
      totalOverdue: Number(totals.total_overdue),
      activeCount: Number(totals.active_count),
      withDebtCount: Number(totals.with_debt_count),
    };
  }

  // ─── Ficha ────────────────────────────────────────────────────────────────

  async findProfile(
    scope: TenantScope,
    uuid: string,
  ): Promise<SupplierProfile> {
    const [row]: Row[] = await this.dataSource.query(
      `
      SELECT sup.uuid::text AS uuid,
             ${this.supplierName('sup')} AS name,
             sup.business_name, sup.firstname, sup.lastname, sup.supplier_code,
             sup.type::text AS type, sup.status::text AS status,
             sup.tax_id, sup.fiscal_regime::text AS fiscal_regime, sup.identity_document, sup.email, sup.phone, sup.website,
             sup.ir_withholding_code, sup.is_ir_withholding_exempt,
             sup.payment_terms_days, sup.credit_limit, sup.notes, sup.created_at,
             debt.balance, debt.overdue, debt.open_invoices, debt.worst_days,
             hist.purchase_count, hist.purchased_total, hist.last_year,
             hist.paid_total, hist.first_date, hist.last_date,
             hist.average_days_to_pay,
             ret.returned_total,
             ord.pending_orders,
             rec.uninvoiced_receipts,
             (SELECT count(*) FROM supplier_products sp
               WHERE sp.supplier_id = sup.id AND sp.is_active)   AS product_count,
             (SELECT count(*) FROM supplier_contacts c
               WHERE c.supplier_id = sup.id)                     AS contact_count,
             (SELECT count(*) FROM supplier_addresses a
               WHERE a.supplier_id = sup.id)                     AS address_count
        FROM suppliers sup
        ${this.debtLateral()}
        ${this.historyLateral()}
        LEFT JOIN LATERAL (
          SELECT coalesce(sum(r.total), 0) AS returned_total
            FROM purchase_returns r
           WHERE r.supplier_id = sup.id AND r.status <> 'CANCELLED'
        ) ret ON TRUE
        LEFT JOIN LATERAL (
          SELECT count(*) AS pending_orders
            FROM purchase_orders o
           WHERE o.supplier_id = sup.id AND o.deleted_at IS NULL
             AND o.status IN ('DRAFT','SENT','CONFIRMED','PARTIALLY_RECEIVED')
        ) ord ON TRUE
        LEFT JOIN LATERAL (
          SELECT count(*) AS uninvoiced_receipts
            FROM purchase_receipts pr
           WHERE pr.supplier_id = sup.id
             AND pr.status <> 'CANCELLED'
             AND NOT EXISTS (SELECT 1 FROM purchases p
                              WHERE p.purchase_receipt_id = pr.id
                                AND p.status <> 'CANCELLED')
        ) rec ON TRUE
       WHERE sup.uuid = $1
         AND sup.store_id = ANY($2::bigint[])
         AND sup.deleted_at IS NULL
      `,
      [uuid, scope.effectiveStoreIds],
    );

    if (!row) throw new NotFoundException(`Proveedor ${uuid} no encontrado`);

    const creditLimit = num(row.credit_limit);
    const balance = num(row.balance);

    return {
      uuid: row.uuid as string,
      name: row.name as string,
      businessName: row.business_name,
      firstname: row.firstname,
      lastname: row.lastname,
      supplierCode: row.supplier_code,
      type: row.type as string,
      status: row.status as string,
      taxId: row.tax_id,
      fiscalRegime: (row.fiscal_regime as FiscalRegime | null) ?? null,
      irWithholdingCode: row.ir_withholding_code ?? null,
      isIrWithholdingExempt: Boolean(row.is_ir_withholding_exempt),
      identityDocument: row.identity_document,
      email: row.email,
      phone: row.phone,
      website: row.website,
      paymentTermsDays: num(row.payment_terms_days),
      creditLimit,
      notes: row.notes,
      createdAt: new Date(row.created_at as string),
      balance,
      overdue: num(row.overdue),
      openInvoiceCount: num(row.open_invoices),
      worstDaysOverdue: maybeNum(row.worst_days),
      available: Number((creditLimit - balance).toFixed(2)),
      purchaseCount: num(row.purchase_count),
      purchasedTotal: num(row.purchased_total),
      purchasedLastYear: num(row.last_year),
      paidTotal: num(row.paid_total),
      returnedTotal: num(row.returned_total),
      firstPurchaseDate: date(row.first_date),
      lastPurchaseDate: date(row.last_date),
      averageDaysToPay:
        row.average_days_to_pay === null
          ? null
          : Number(Number(row.average_days_to_pay).toFixed(1)),
      pendingOrderCount: num(row.pending_orders),
      uninvoicedReceiptCount: num(row.uninvoiced_receipts),
      productCount: num(row.product_count),
      contactCount: num(row.contact_count),
      addressCount: num(row.address_count),
    };
  }

  // ─── Contactos y direcciones ──────────────────────────────────────────────

  async findContacts(
    scope: TenantScope,
    supplierUuid: string,
  ): Promise<SupplierContactRow[]> {
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT c.uuid::text AS uuid,
             coalesce(NULLIF(btrim(concat_ws(' ', c.firstname, c.lastname)), ''),
                      'Sin nombre') AS name,
             c.position, c.email, c.phone, c.is_primary
        FROM supplier_contacts c
        JOIN suppliers sup ON sup.id = c.supplier_id
       WHERE sup.uuid = $1 AND sup.store_id = ANY($2::bigint[])
       ORDER BY c.is_primary DESC, c.id
      `,
      [supplierUuid, scope.effectiveStoreIds],
    );

    return rows.map((row) => ({
      uuid: row.uuid as string,
      name: row.name as string,
      position: row.position,
      email: row.email,
      phone: row.phone,
      isPrimary: Boolean(row.is_primary),
    }));
  }

  async findAddresses(
    scope: TenantScope,
    supplierUuid: string,
  ): Promise<SupplierAddressRow[]> {
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT a.uuid::text AS uuid, a.label, a.address, a.city, a.state,
             a.is_billing, a.is_shipping
        FROM supplier_addresses a
        JOIN suppliers sup ON sup.id = a.supplier_id
       WHERE sup.uuid = $1 AND sup.store_id = ANY($2::bigint[])
       ORDER BY a.is_billing DESC, a.id
      `,
      [supplierUuid, scope.effectiveStoreIds],
    );

    return rows.map((row) => ({
      uuid: row.uuid as string,
      label: row.label,
      address: row.address,
      city: row.city,
      state: row.state,
      isBilling: Boolean(row.is_billing),
      isShipping: Boolean(row.is_shipping),
    }));
  }

  // ─── Productos que surte ──────────────────────────────────────────────────

  async findProducts(
    scope: TenantScope,
    args: FetchSupplierProductsArgs,
  ): Promise<SupplierProductsView> {
    const { page, take, supplierUuid, branchUuid, search } = args;
    const skip = (page - 1) * take;

    const fromClause = `
        FROM supplier_products sp
        JOIN suppliers sup      ON sup.id = sp.supplier_id
        JOIN product_variants v ON v.id = sp.product_variant_id
        JOIN products p         ON p.id = v.product_id`;

    const where = `
        sup.uuid = $1
    AND sup.store_id = ANY($2::bigint[])
    AND sp.is_active
    AND ($3::text IS NULL OR p.name ILIKE '%' || $3 || '%'
                          OR v.sku  ILIKE '%' || $3 || '%'
                          OR sp.supplier_sku ILIKE '%' || $3 || '%')
    AND ($4::boolean IS NOT TRUE OR sp.is_preferred)`;

    const params = [
      supplierUuid,
      scope.effectiveStoreIds,
      search?.trim() || null,
      args.preferredOnly ?? null,
    ];

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT v.uuid::text AS variant_uuid, p.name AS product_name,
             v.name AS variant_name, v.sku,
             sp.supplier_sku, sp.current_cost, sp.last_cost,
             sp.minimum_order_quantity, sp.lead_time_days, sp.is_preferred,
             stock.quantity, stock.average_cost,
             purchased.unit_cost AS last_purchased_cost,
             purchased.purchase_date AS last_purchased_at,
             (SELECT count(*) FROM supplier_products o
                JOIN suppliers os ON os.id = o.supplier_id
               WHERE o.product_variant_id = v.id AND o.is_active
                 AND o.supplier_id <> sup.id
                 AND os.deleted_at IS NULL)               AS other_suppliers
      ${fromClause}
        LEFT JOIN LATERAL (
          SELECT coalesce(sum(ib.quantity), 0)  AS quantity,
                 max(ib.average_cost)           AS average_cost
            FROM inventory_balances ib
            JOIN store_branches b ON b.id = ib.store_branch_id
           WHERE ib.product_variant_id = v.id
             AND ($5::uuid IS NULL OR b.uuid = $5::uuid)
             AND b.store_id = sup.store_id
        ) stock ON TRUE
        LEFT JOIN LATERAL (
          -- El último costo **real**: el de la factura, no el de la lista que
          -- pasó el proveedor. Son distintos más veces de las que uno cree.
          SELECT pi.unit_cost, pu.purchase_date
            FROM purchase_items pi
            JOIN purchases pu ON pu.id = pi.purchase_id
           WHERE pi.product_variant_id = v.id
             AND pu.supplier_id = sup.id
             AND pu.status <> 'CANCELLED'
           ORDER BY pu.purchase_date DESC, pu.id DESC
           LIMIT 1
        ) purchased ON TRUE
       WHERE ${where}
       ORDER BY sp.is_preferred DESC, p.name, v.name NULLS FIRST
       LIMIT $6 OFFSET $7
      `,
      [...params, branchUuid ?? null, take, skip],
    );

    const [count]: Array<{ total: string }> = await this.dataSource.query(
      `SELECT count(*) AS total ${fromClause} WHERE ${where}`,
      params,
    );

    const data = rows.map((row): SupplierProductRow => ({
      variantUuid: row.variant_uuid as string,
      productName: row.product_name as string,
      variantName: row.variant_name,
      sku: row.sku,
      supplierSku: row.supplier_sku,
      currentCost: maybeNum(row.current_cost),
      lastCost: maybeNum(row.last_cost),
      averageCost: maybeNum(row.average_cost),
      minimumOrderQuantity: maybeNum(row.minimum_order_quantity),
      leadTimeDays: maybeNum(row.lead_time_days),
      isPreferred: Boolean(row.is_preferred),
      stock: num(row.quantity),
      lastPurchasedCost: maybeNum(row.last_purchased_cost),
      lastPurchasedAt: date(row.last_purchased_at),
      otherSuppliers: num(row.other_suppliers),
    }));

    return paginate(page, take, data, Number(count.total));
  }

  // ─── Estado de cuenta ─────────────────────────────────────────────────────

  /**
   * El estado de cuenta del proveedor, con saldo de arranque.
   *
   * `signedAmount` lo pone el servidor y no la pantalla: qué tipos suman y qué
   * tipos restan es una regla del negocio, y repetirla en el navegador es la
   * forma de que un día no coincidan.
   */
  async findStatement(
    scope: TenantScope,
    args: FetchSupplierStatementArgs,
  ): Promise<SupplierStatementView> {
    const { page, take, supplierUuid, from, to } = args;
    const skip = (page - 1) * take;

    const fromClause = `
        FROM supplier_account_transactions t
        JOIN supplier_credit_accounts acc ON acc.id = t.supplier_account_id
        JOIN suppliers sup                ON sup.id = acc.supplier_id`;

    const where = `
        sup.uuid = $1
    AND acc.store_id = ANY($2::bigint[])
    AND ($3::date IS NULL OR t.created_at::date >= $3::date)
    AND ($4::date IS NULL OR t.created_at::date <= $4::date)`;

    const params = [
      supplierUuid,
      scope.effectiveStoreIds,
      from ?? null,
      to ?? null,
    ];

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT t.uuid::text AS uuid, t.created_at,
             t.transaction_type::text AS transaction_type,
             t.amount, t.balance_after, t.reference, t.notes,
             CASE WHEN t.ir_withholding_id IS NOT NULL THEN irw.withholding_number
                  ELSE coalesce(pu.purchase_number, pr.return_number) END AS document_number,
             NULLIF(btrim(concat_ws(' ', usr.firstname, usr.lastname)), '') AS user_name
      ${fromClause}
        LEFT JOIN purchases pu       ON pu.id = t.purchase_id
        LEFT JOIN purchase_returns pr ON pr.id = t.purchase_return_id
        LEFT JOIN ir_withholdings irw ON irw.id = t.ir_withholding_id
        LEFT JOIN users usr          ON usr.id = t.created_by
       WHERE ${where}
       ORDER BY t.created_at DESC, t.id DESC
       LIMIT $5 OFFSET $6
      `,
      [...params, take, skip],
    );

    const [summary]: Array<Record<string, string | null>> =
      await this.dataSource.query(
        `
      SELECT count(*) AS total,
             coalesce(sum(t.amount) FILTER (WHERE t.transaction_type = 'PURCHASE'), 0) AS charged,
             coalesce(sum(t.amount) FILTER (WHERE t.transaction_type = 'PAYMENT'), 0)  AS paid,
             coalesce(sum(t.amount) FILTER (WHERE t.transaction_type = 'RETURN'), 0)   AS returned
      ${fromClause}
       WHERE ${where}
      `,
        params,
      );

    // El saldo de arranque es el `balance_after` del último movimiento **antes**
    // del rango. Se lee de ahí y no se recalcula sumando: es el número que quedó
    // escrito, y recalcularlo esconde cualquier descuadre en vez de enseñarlo.
    const [opening]: Array<{ balance: string | null }> =
      await this.dataSource.query(
        `
      SELECT t.balance_after AS balance
      ${fromClause}
       WHERE sup.uuid = $1
         AND acc.store_id = ANY($2::bigint[])
         AND ($3::date IS NULL OR t.created_at::date < $3::date)
         AND ($3::date IS NOT NULL)
       ORDER BY t.created_at DESC, t.id DESC
       LIMIT 1
      `,
        [supplierUuid, scope.effectiveStoreIds, from ?? null],
      );

    const [current]: Array<{ balance: string | null }> =
      await this.dataSource.query(
        `SELECT acc.current_balance AS balance
           FROM supplier_credit_accounts acc
           JOIN suppliers sup ON sup.id = acc.supplier_id
          WHERE sup.uuid = $1 AND acc.store_id = ANY($2::bigint[])`,
        [supplierUuid, scope.effectiveStoreIds],
      );

    const data = rows.map((row): SupplierStatementRow => ({
      uuid: row.uuid as string,
      createdAt: new Date(row.created_at as string),
      transactionType: row.transaction_type as string,
      amount: num(row.amount),
      signedAmount: this.sign(row.transaction_type as string, num(row.amount)),
      balanceAfter: num(row.balance_after),
      reference: row.reference,
      documentNumber: row.document_number,
      notes: row.notes,
      createdByName: row.user_name,
    }));

    return {
      ...paginate(page, take, data, Number(summary.total)),
      openingBalance: opening ? Number(opening.balance ?? 0) : 0,
      closingBalance: current ? Number(current.balance ?? 0) : 0,
      chargedTotal: Number(summary.charged ?? 0),
      paidTotal: Number(summary.paid ?? 0),
      returnedTotal: Number(summary.returned ?? 0),
    };
  }

  // ─── Piezas compartidas ───────────────────────────────────────────────────

  /**
   * La factura y la retención anulada suben la deuda; pagar, devolver, anular
   * una factura y retener la bajan.
   */
  private sign(type: string, amount: number): number {
    return type === 'PURCHASE' || type === 'WITHHOLDING_VOID'
      ? amount
      : -amount;
  }

  private supplierName(alias: string): string {
    return `coalesce(NULLIF(${alias}.business_name, ''),
                     NULLIF(btrim(concat_ws(' ', ${alias}.firstname, ${alias}.lastname)), ''),
                     'Sin nombre')`;
  }

  /**
   * Lo que se le debe.
   *
   * Sale de `purchases` y no del saldo de la cuenta a propósito: el saldo dice
   * cuánto, pero solo las facturas dicen **desde cuándo**, y sin eso no hay
   * vencido que enseñar.
   */
  private debtLateral(): string {
    return `
        LEFT JOIN LATERAL (
          SELECT coalesce(sum(p.total - p.paid_total - p.withheld_amount), 0) AS balance,
                 coalesce(sum(CASE WHEN p.due_date IS NOT NULL AND p.due_date < CURRENT_DATE
                                   THEN p.total - p.paid_total - p.withheld_amount ELSE 0 END), 0) AS overdue,
                 count(*) AS open_invoices,
                 max(CASE WHEN p.due_date IS NOT NULL AND p.due_date < CURRENT_DATE
                          THEN CURRENT_DATE - p.due_date END) AS worst_days
            FROM purchases p
           WHERE p.supplier_id = sup.id
             AND p.status <> 'CANCELLED'
             AND p.total - p.paid_total - p.withheld_amount > 0
        ) debt ON TRUE`;
  }

  /**
   * El historial de compra.
   *
   * `average_days_to_pay` se calcula sobre las facturas **ya saldadas**: una que
   * lleva tres meses sin pagar no tiene días de pago todavía, y meterla como
   * cero haría que la tienda pareciera puntualísima justo cuando no lo es.
   */
  private historyLateral(): string {
    return `
        LEFT JOIN LATERAL (
          SELECT count(*) AS purchase_count,
                 coalesce(sum(p.total), 0)      AS purchased_total,
                 coalesce(sum(p.paid_total), 0) AS paid_total,
                 coalesce(sum(CASE WHEN p.purchase_date >= CURRENT_DATE - INTERVAL '1 year'
                                   THEN p.total ELSE 0 END), 0) AS last_year,
                 min(p.purchase_date) AS first_date,
                 max(p.purchase_date) AS last_date,
                 avg(CASE WHEN p.total - p.paid_total - p.withheld_amount <= 0
                          THEN (SELECT max(pay.created_at::date - p.purchase_date)
                                  FROM purchase_payments pay
                                 WHERE pay.purchase_id = p.id
                                   AND pay.status <> 'CANCELLED') END) AS average_days_to_pay
            FROM purchases p
           WHERE p.supplier_id = sup.id AND p.status <> 'CANCELLED'
        ) hist ON TRUE`;
  }
}
