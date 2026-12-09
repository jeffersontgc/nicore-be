import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import {
  PurchaseOrderStatus,
  PurchaseReceiptStatus,
  PurchaseReturnStatus,
  PurchaseStatus,
  VatCreditStatus,
} from '../../utils/enums';
import {
  PayableRow,
  PurchaseInvoiceRow,
  PurchaseInvoicesView,
  PurchaseLineRow,
  PurchaseOrderRow,
  PurchaseOrdersView,
  PurchasePaymentRow,
  PurchaseReceiptRow,
  PurchaseReceiptsView,
  PurchaseReturnRow,
  PurchaseReturnsView,
  VariantTaxDefault,
} from '../models/purchase-views';
import {
  FetchInvoicesViewArgs,
  FetchOrdersViewArgs,
  FetchPurchaseViewArgs,
  FetchReceiptsViewArgs,
} from '../dto/fetch-purchase-views.args';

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

/**
 * Las pantallas de compras.
 *
 * SQL plano y una consulta por pantalla, por lo mismo que en inventario: los
 * cuatro listados cruzan documento, proveedor, sucursal y líneas, y devuelven
 * una fila de texto con las sumas hechas. Con relaciones, cada fila arrastra el
 * proveedor entero y las líneas piden su propio viaje.
 */
@Injectable()
export class PurchaseViewsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ─── Pedidos ──────────────────────────────────────────────────────────────

  async findOrders(
    scope: TenantScope,
    args: FetchOrdersViewArgs,
  ): Promise<PurchaseOrdersView> {
    const { page, take, branchUuid, supplierUuid, search, from, to, status } =
      args;
    const skip = (page - 1) * take;

    const where = `
        o.store_id = ANY($1::bigint[])
    AND o.deleted_at IS NULL
    AND ($2::uuid IS NULL OR b.uuid = $2::uuid)
    AND ($3::uuid IS NULL OR sup.uuid = $3::uuid)
    AND ($4::text IS NULL OR o.order_number ILIKE '%' || $4 || '%'
                          OR o.supplier_reference ILIKE '%' || $4 || '%')
    AND ($5::date IS NULL OR o.order_date >= $5::date)
    AND ($6::date IS NULL OR o.order_date <= $6::date)
    AND ($7::text IS NULL OR o.status::text = $7)
    AND ($8::boolean IS NOT TRUE
         OR o.status IN ('DRAFT','SENT','CONFIRMED','PARTIALLY_RECEIVED'))`;

    const fromClause = `
        FROM purchase_orders o
        JOIN suppliers sup      ON sup.id = o.supplier_id
        JOIN store_branches b   ON b.id = o.store_branch_id`;

    const params = [
      scope.effectiveStoreIds,
      branchUuid ?? null,
      supplierUuid ?? null,
      search?.trim() || null,
      from ?? null,
      to ?? null,
      status ?? null,
      args.pendingOnly ?? null,
    ];

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT o.uuid::text AS uuid, o.order_number, o.status::text AS status,
             sup.uuid::text AS supplier_uuid,
             ${this.supplierName('sup')} AS supplier_name,
             b.name AS branch_name,
             o.supplier_reference, o.order_date, o.expected_date,
             o.total, o.notes, o.created_at,
             count(i.id)                                  AS line_count,
             coalesce(sum(i.ordered_quantity), 0)         AS ordered_total,
             coalesce(sum(i.received_quantity), 0)        AS received_total
      ${fromClause}
        LEFT JOIN purchase_order_items i ON i.purchase_order_id = o.id
       WHERE ${where}
       GROUP BY o.id, sup.id, b.name
       ORDER BY o.expected_date NULLS LAST, o.created_at DESC
       LIMIT $9 OFFSET $10
      `,
      [...params, take, skip],
    );

    const [count]: Array<{ total: string }> = await this.dataSource.query(
      `SELECT count(*) AS total ${fromClause} WHERE ${where}`,
      params,
    );

    return paginate(
      page,
      take,
      rows.map((row): PurchaseOrderRow => ({
        uuid: row.uuid as string,
        orderNumber: row.order_number as string,
        status: row.status as PurchaseOrderStatus,
        supplierUuid: row.supplier_uuid as string,
        supplierName: row.supplier_name as string,
        branchName: row.branch_name as string,
        supplierReference: row.supplier_reference,
        orderDate: new Date(row.order_date as string),
        expectedDate: row.expected_date ? new Date(row.expected_date) : null,
        lineCount: Number(row.line_count),
        orderedTotal: Number(row.ordered_total),
        receivedTotal: Number(row.received_total),
        total: Number(row.total),
        notes: row.notes,
        createdAt: new Date(row.created_at as string),
      })),
      Number(count.total),
    );
  }

  // ─── Recepciones ──────────────────────────────────────────────────────────

  async findReceipts(
    scope: TenantScope,
    args: FetchReceiptsViewArgs,
  ): Promise<PurchaseReceiptsView> {
    const { page, take, branchUuid, supplierUuid, search, from, to } = args;
    const skip = (page - 1) * take;

    const where = `
        r.store_id = ANY($1::bigint[])
    AND ($2::uuid IS NULL OR b.uuid = $2::uuid)
    AND ($3::uuid IS NULL OR sup.uuid = $3::uuid)
    AND ($4::text IS NULL OR r.receipt_number ILIKE '%' || $4 || '%'
                          OR r.supplier_delivery_reference ILIKE '%' || $4 || '%')
    AND ($5::date IS NULL OR r.created_at >= $5::date)
    AND ($6::date IS NULL OR r.created_at < ($6::date + interval '1 day'))
    AND ($7::boolean IS NOT TRUE
         OR NOT EXISTS (SELECT 1 FROM purchases p WHERE p.purchase_receipt_id = r.id
                          AND p.status <> 'CANCELLED'))`;

    const fromClause = `
        FROM purchase_receipts r
        JOIN suppliers sup    ON sup.id = r.supplier_id
        JOIN store_branches b ON b.id = r.store_branch_id`;

    const params = [
      scope.effectiveStoreIds,
      branchUuid ?? null,
      supplierUuid ?? null,
      search?.trim() || null,
      from ?? null,
      to ?? null,
      args.uninvoicedOnly ?? null,
    ];

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT r.uuid::text AS uuid, r.receipt_number, r.status::text AS status,
             sup.uuid::text AS supplier_uuid,
             ${this.supplierName('sup')} AS supplier_name,
             b.name AS branch_name,
             o.order_number,
             r.supplier_delivery_reference AS delivery_reference,
             ${this.userName('usr')} AS user_name,
             r.received_at, r.created_at,
             count(i.id)                            AS line_count,
             coalesce(sum(i.received_quantity), 0)  AS received_quantity,
             coalesce(sum(i.received_quantity * i.unit_cost), 0) AS cost_total,
             EXISTS (SELECT 1 FROM purchases p WHERE p.purchase_receipt_id = r.id
                       AND p.status <> 'CANCELLED') AS is_invoiced
      ${fromClause}
        LEFT JOIN purchase_orders o ON o.id = r.purchase_order_id
        LEFT JOIN users usr         ON usr.id = r.received_by
        LEFT JOIN purchase_receipt_items i ON i.purchase_receipt_id = r.id
       WHERE ${where}
       GROUP BY r.id, sup.id, b.name, o.order_number, usr.firstname, usr.lastname
       ORDER BY r.created_at DESC
       LIMIT $8 OFFSET $9
      `,
      [...params, take, skip],
    );

    const [count]: Array<{ total: string }> = await this.dataSource.query(
      `SELECT count(*) AS total ${fromClause} WHERE ${where}`,
      params,
    );

    return paginate(
      page,
      take,
      rows.map((row): PurchaseReceiptRow => ({
        uuid: row.uuid as string,
        receiptNumber: row.receipt_number as string,
        status: row.status as PurchaseReceiptStatus,
        supplierUuid: row.supplier_uuid as string,
        supplierName: row.supplier_name as string,
        branchName: row.branch_name as string,
        orderNumber: row.order_number,
        deliveryReference: row.delivery_reference,
        userName: row.user_name,
        lineCount: Number(row.line_count),
        receivedQuantity: Number(row.received_quantity),
        costTotal: Number(row.cost_total),
        isInvoiced: String(row.is_invoiced) === 'true',
        receivedAt: row.received_at ? new Date(row.received_at) : null,
        createdAt: new Date(row.created_at as string),
      })),
      Number(count.total),
    );
  }

  // ─── Facturas ─────────────────────────────────────────────────────────────

  async findInvoices(
    scope: TenantScope,
    args: FetchInvoicesViewArgs,
  ): Promise<PurchaseInvoicesView> {
    const { page, take, branchUuid, supplierUuid, search, from, to, status } =
      args;
    const skip = (page - 1) * take;

    const where = `
        p.store_id = ANY($1::bigint[])
    AND ($2::uuid IS NULL OR b.uuid = $2::uuid)
    AND ($3::uuid IS NULL OR sup.uuid = $3::uuid)
    AND ($4::text IS NULL OR p.purchase_number ILIKE '%' || $4 || '%'
                          OR p.supplier_invoice_number ILIKE '%' || $4 || '%')
    AND ($5::date IS NULL OR p.purchase_date >= $5::date)
    AND ($6::date IS NULL OR p.purchase_date <= $6::date)
    AND ($7::text IS NULL OR p.status::text = $7)
    AND ($8::boolean IS NOT TRUE
         OR (p.status <> 'CANCELLED' AND p.total - p.paid_total - p.withheld_amount > 0))
    AND ($9::boolean IS NOT TRUE
         OR (p.status <> 'CANCELLED' AND p.total - p.paid_total - p.withheld_amount > 0
             AND p.due_date IS NOT NULL AND p.due_date < CURRENT_DATE))`;

    const fromClause = `
        FROM purchases p
        JOIN suppliers sup    ON sup.id = p.supplier_id
        JOIN store_branches b ON b.id = p.store_branch_id`;

    const params = [
      scope.effectiveStoreIds,
      branchUuid ?? null,
      supplierUuid ?? null,
      search?.trim() || null,
      from ?? null,
      to ?? null,
      status ?? null,
      args.unpaidOnly ?? null,
      args.overdueOnly ?? null,
    ];

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT p.uuid::text AS uuid, p.purchase_number, p.supplier_invoice_number,
             p.status::text AS status,
             sup.uuid::text AS supplier_uuid,
             ${this.supplierName('sup')} AS supplier_name,
             b.name AS branch_name,
             p.purchase_date, p.due_date,
             coalesce(p.supplier_invoice_date, p.purchase_date) AS supplier_invoice_date,
             p.supplier_tax_id, p.tax_adjustment,
             p.vat_credit_status::text AS vat_credit_status,
             CASE WHEN p.due_date IS NULL THEN NULL
                  ELSE (CURRENT_DATE - p.due_date) END AS days_overdue,
             p.subtotal, p.tax_total, p.total, p.paid_total, p.withheld_amount,
             (p.total - p.paid_total - p.withheld_amount) AS pending,
             p.created_at,
             (SELECT count(*) FROM purchase_items pi WHERE pi.purchase_id = p.id) AS line_count,
             irw.uuid::text AS ir_uuid, irw.withholding_number AS ir_number,
             irw.code AS ir_code, irw.rate AS ir_rate,
             irw.base_amount AS ir_base_amount, irw.amount AS ir_amount,
             irw.withheld_on::text AS ir_withheld_on
      ${fromClause}
        LEFT JOIN ir_withholdings irw ON irw.purchase_id = p.id
                                     AND irw.status = 'ACTIVE'
       WHERE ${where}
       ORDER BY (p.total - p.paid_total - p.withheld_amount > 0) DESC, p.due_date NULLS LAST, p.created_at DESC
       LIMIT $10 OFFSET $11
      `,
      [...params, take, skip],
    );

    const [totals]: Array<{
      total: string;
      pending: string;
      overdue: string;
    }> = await this.dataSource.query(
      `
      SELECT count(*) AS total,
             coalesce(sum(CASE WHEN p.status <> 'CANCELLED'
                               THEN p.total - p.paid_total - p.withheld_amount ELSE 0 END), 0) AS pending,
             coalesce(sum(CASE WHEN p.status <> 'CANCELLED'
                                AND p.due_date IS NOT NULL AND p.due_date < CURRENT_DATE
                               THEN p.total - p.paid_total - p.withheld_amount ELSE 0 END), 0) AS overdue
      ${fromClause}
       WHERE ${where}
      `,
      params,
    );

    return {
      ...paginate(
        page,
        take,
        rows.map((row): PurchaseInvoiceRow => ({
          uuid: row.uuid as string,
          purchaseNumber: row.purchase_number as string,
          supplierInvoiceNumber: row.supplier_invoice_number,
          status: row.status as PurchaseStatus,
          supplierUuid: row.supplier_uuid as string,
          supplierName: row.supplier_name as string,
          branchName: row.branch_name as string,
          purchaseDate: new Date(row.purchase_date as string),
          supplierInvoiceDate: new Date(row.supplier_invoice_date as string),
          supplierTaxId: row.supplier_tax_id,
          dueDate: row.due_date ? new Date(row.due_date) : null,
          daysOverdue:
            row.days_overdue === null ? null : Number(row.days_overdue),
          lineCount: Number(row.line_count),
          subtotal: Number(row.subtotal),
          taxTotal: Number(row.tax_total),
          taxAdjustment: Number(row.tax_adjustment),
          vatCreditStatus: row.vat_credit_status as VatCreditStatus,
          total: Number(row.total),
          paidTotal: Number(row.paid_total),
          withheldAmount: Number(row.withheld_amount),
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
          pending: Number(row.pending),
          createdAt: new Date(row.created_at as string),
        })),
        Number(totals.total),
      ),
      pendingTotal: Number(totals.pending),
      overdueTotal: Number(totals.overdue),
    };
  }

  // ─── Devoluciones ─────────────────────────────────────────────────────────

  async findReturns(
    scope: TenantScope,
    args: FetchPurchaseViewArgs,
  ): Promise<PurchaseReturnsView> {
    const { page, take, branchUuid, supplierUuid, search, from, to } = args;
    const skip = (page - 1) * take;

    const where = `
        r.store_id = ANY($1::bigint[])
    AND ($2::uuid IS NULL OR b.uuid = $2::uuid)
    AND ($3::uuid IS NULL OR sup.uuid = $3::uuid)
    AND ($4::text IS NULL OR r.return_number ILIKE '%' || $4 || '%')
    AND ($5::date IS NULL OR r.created_at >= $5::date)
    AND ($6::date IS NULL OR r.created_at < ($6::date + interval '1 day'))`;

    const fromClause = `
        FROM purchase_returns r
        JOIN suppliers sup    ON sup.id = r.supplier_id
        JOIN store_branches b ON b.id = r.store_branch_id`;

    const params = [
      scope.effectiveStoreIds,
      branchUuid ?? null,
      supplierUuid ?? null,
      search?.trim() || null,
      from ?? null,
      to ?? null,
    ];

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT r.uuid::text AS uuid, r.return_number, r.status::text AS status,
             ${this.supplierName('sup')} AS supplier_name,
             b.name AS branch_name,
             p.purchase_number, r.reason, r.subtotal, r.tax_total, r.total, r.created_at,
             count(i.id) AS line_count
      ${fromClause}
        LEFT JOIN purchases p ON p.id = r.purchase_id
        LEFT JOIN purchase_return_items i ON i.purchase_return_id = r.id
       WHERE ${where}
       GROUP BY r.id, sup.id, b.name, p.purchase_number
       ORDER BY r.created_at DESC
       LIMIT $7 OFFSET $8
      `,
      [...params, take, skip],
    );

    const [count]: Array<{ total: string }> = await this.dataSource.query(
      `SELECT count(*) AS total ${fromClause} WHERE ${where}`,
      params,
    );

    return paginate(
      page,
      take,
      rows.map((row): PurchaseReturnRow => ({
        uuid: row.uuid as string,
        returnNumber: row.return_number as string,
        status: row.status as PurchaseReturnStatus,
        supplierName: row.supplier_name as string,
        branchName: row.branch_name as string,
        purchaseNumber: row.purchase_number,
        reason: row.reason,
        lineCount: Number(row.line_count),
        subtotal: Number(row.subtotal),
        taxTotal: Number(row.tax_total),
        total: Number(row.total),
        createdAt: new Date(row.created_at as string),
      })),
      Number(count.total),
    );
  }

  // ─── Impuestos por defecto ────────────────────────────────────────────────

  /**
   * Impuestos activos de cada variante, en una consulta. Las variantes ajenas o
   * inexistentes se omiten sin error; una variante sin impuestos trae `[]`.
   */
  async findVariantTaxDefaults(
    scope: TenantScope,
    variantUuids: string[],
  ): Promise<VariantTaxDefault[]> {
    if (variantUuids.length === 0) return [];

    const rows: Array<{ variant_uuid: string; tax_uuids: string[] }> =
      await this.dataSource.query(
        `
        SELECT pv.uuid::text AS variant_uuid,
               coalesce(
                 array_agg(t.uuid::text ORDER BY t.id)
                   FILTER (WHERE t.id IS NOT NULL),
                 '{}'
               ) AS tax_uuids
          FROM product_variants pv
          LEFT JOIN product_variant_taxes pvt ON pvt.product_variant_id = pv.id
          LEFT JOIN taxes t ON t.id = pvt.tax_id
                           AND t.is_active = true
                           AND t.store_id = pv.store_id
         WHERE pv.store_id = ANY($1::bigint[])
           AND pv.uuid = ANY($2::uuid[])
           AND pv.deleted_at IS NULL
         GROUP BY pv.uuid
        `,
        [scope.effectiveStoreIds, variantUuids],
      );

    return rows.map((row) => ({
      variantUuid: row.variant_uuid,
      taxUuids: row.tax_uuids,
    }));
  }

  // ─── Lo que hay que pagar ─────────────────────────────────────────────────

  /**
   * La deuda agrupada por proveedor.
   *
   * Es la pantalla que contesta la pregunta con la que se abre la semana: a
   * quién hay que pagarle y cuánto está vencido. Agrupada y no factura por
   * factura porque al proveedor se le paga de una, no papel por papel.
   */
  async findPayables(scope: TenantScope): Promise<PayableRow[]> {
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT sup.uuid::text AS supplier_uuid,
             ${this.supplierName('sup')} AS supplier_name,
             count(*) AS invoice_count,
             coalesce(sum(p.total - p.paid_total - p.withheld_amount), 0) AS pending,
             coalesce(sum(CASE WHEN p.due_date IS NOT NULL AND p.due_date < CURRENT_DATE
                               THEN p.total - p.paid_total - p.withheld_amount ELSE 0 END), 0) AS overdue,
             min(p.due_date) AS next_due_date,
             max(CASE WHEN p.due_date IS NOT NULL AND p.due_date < CURRENT_DATE
                      THEN CURRENT_DATE - p.due_date END) AS worst_days_overdue
        FROM purchases p
        JOIN suppliers sup ON sup.id = p.supplier_id
       WHERE p.store_id = ANY($1::bigint[])
         AND p.status <> 'CANCELLED'
         AND p.total - p.paid_total - p.withheld_amount > 0
       GROUP BY sup.id
       ORDER BY overdue DESC, next_due_date NULLS LAST
      `,
      [scope.effectiveStoreIds],
    );

    return rows.map((row) => ({
      supplierUuid: row.supplier_uuid as string,
      supplierName: row.supplier_name as string,
      invoiceCount: Number(row.invoice_count),
      pending: Number(row.pending),
      overdue: Number(row.overdue),
      nextDueDate: row.next_due_date ? new Date(row.next_due_date) : null,
      worstDaysOverdue:
        row.worst_days_overdue === null ? null : Number(row.worst_days_overdue),
    }));
  }

  // ─── Líneas y pagos de un documento ───────────────────────────────────────

  async findOrderLines(
    scope: TenantScope,
    uuid: string,
  ): Promise<PurchaseLineRow[]> {
    return this.lines(
      scope,
      uuid,
      `
      SELECT v.uuid::text AS variant_uuid, i.product_name, i.sku,
             ${this.unit()} AS unit,
             i.ordered_quantity AS quantity, i.received_quantity,
             i.unit_cost, i.discount_amount, i.tax_amount, i.total,
             NULL AS batch_number, NULL::date AS expiration_date, NULL AS notes
        FROM purchase_order_items i
        JOIN purchase_orders d  ON d.id = i.purchase_order_id
        JOIN product_variants v ON v.id = i.product_variant_id
        LEFT JOIN units u       ON u.id = v.unit_id
       WHERE d.uuid = $1::uuid AND d.store_id = ANY($2::bigint[])
       ORDER BY i.product_name`,
      'purchase_orders',
    );
  }

  async findReceiptLines(
    scope: TenantScope,
    uuid: string,
  ): Promise<PurchaseLineRow[]> {
    return this.lines(
      scope,
      uuid,
      `
      SELECT v.uuid::text AS variant_uuid,
             coalesce(p.name, v.sku) AS product_name, v.sku,
             ${this.unit()} AS unit,
             i.received_quantity AS quantity, 0 AS received_quantity,
             i.unit_cost, 0 AS discount_amount, 0 AS tax_amount,
             (i.received_quantity * i.unit_cost) AS total,
             i.batch_number, i.expiration_date, i.notes
        FROM purchase_receipt_items i
        JOIN purchase_receipts d ON d.id = i.purchase_receipt_id
        JOIN product_variants v  ON v.id = i.product_variant_id
        JOIN products p          ON p.id = v.product_id
        LEFT JOIN units u        ON u.id = v.unit_id
       WHERE d.uuid = $1::uuid AND d.store_id = ANY($2::bigint[])
       ORDER BY p.name`,
      'purchase_receipts',
    );
  }

  async findInvoiceLines(
    scope: TenantScope,
    uuid: string,
  ): Promise<PurchaseLineRow[]> {
    return this.lines(
      scope,
      uuid,
      `
      SELECT v.uuid::text AS variant_uuid, i.product_name, i.sku,
             ${this.unit()} AS unit,
             i.quantity, 0 AS received_quantity,
             i.unit_cost, i.discount_amount, i.tax_amount, i.total,
             NULL AS batch_number, NULL::date AS expiration_date, NULL AS notes
        FROM purchase_items i
        JOIN purchases d        ON d.id = i.purchase_id
        JOIN product_variants v ON v.id = i.product_variant_id
        LEFT JOIN units u       ON u.id = v.unit_id
       WHERE d.uuid = $1::uuid AND d.store_id = ANY($2::bigint[])
       ORDER BY i.product_name`,
      'purchases',
    );
  }

  async findReturnLines(
    scope: TenantScope,
    uuid: string,
  ): Promise<PurchaseLineRow[]> {
    return this.lines(
      scope,
      uuid,
      `
      SELECT v.uuid::text AS variant_uuid,
             coalesce(p.name, v.sku) AS product_name, v.sku,
             ${this.unit()} AS unit,
             i.quantity, 0 AS received_quantity,
             i.unit_cost, 0 AS discount_amount, i.tax_amount, i.total,
             NULL AS batch_number, NULL::date AS expiration_date, i.reason AS notes
        FROM purchase_return_items i
        JOIN purchase_returns d ON d.id = i.purchase_return_id
        JOIN product_variants v ON v.id = i.product_variant_id
        JOIN products p         ON p.id = v.product_id
        LEFT JOIN units u       ON u.id = v.unit_id
       WHERE d.uuid = $1::uuid AND d.store_id = ANY($2::bigint[])
       ORDER BY p.name`,
      'purchase_returns',
    );
  }

  /** Los pagos aplicados a una factura, con si salieron de la gaveta. */
  async findInvoicePayments(
    scope: TenantScope,
    uuid: string,
  ): Promise<PurchasePaymentRow[]> {
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT pay.uuid::text AS uuid, pay.amount, pay.reference, pay.paid_at,
             pm.name AS method_name,
             ${this.userName('usr')} AS user_name,
             (pay.cash_session_id IS NOT NULL) AS from_cash_drawer
        FROM purchase_payments pay
        JOIN purchases p           ON p.id = pay.purchase_id
        LEFT JOIN payment_methods pm ON pm.id = pay.payment_method_id
        LEFT JOIN users usr          ON usr.id = pay.created_by
       WHERE p.uuid = $1::uuid AND p.store_id = ANY($2::bigint[])
       ORDER BY pay.paid_at DESC, pay.id DESC
      `,
      [uuid, scope.effectiveStoreIds],
    );

    return rows.map((row) => ({
      uuid: row.uuid as string,
      amount: Number(row.amount),
      methodName: row.method_name,
      reference: row.reference,
      userName: row.user_name,
      fromCashDrawer: String(row.from_cash_drawer) === 'true',
      paidAt: row.paid_at ? new Date(row.paid_at) : null,
    }));
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  private async lines(
    scope: TenantScope,
    uuid: string,
    sql: string,
    table: string,
  ): Promise<PurchaseLineRow[]> {
    const rows: Row[] = await this.dataSource.query(sql, [
      uuid,
      scope.effectiveStoreIds,
    ]);

    // Un documento sin líneas y uno que no existe se ven igual desde fuera: se
    // distinguen aquí para que el segundo diga "no encontrado".
    if (rows.length === 0) {
      const [found] = await this.dataSource.query<Array<{ id: string }>>(
        `SELECT id FROM ${table} WHERE uuid = $1::uuid AND store_id = ANY($2::bigint[])`,
        [uuid, scope.effectiveStoreIds],
      );
      if (!found)
        throw new NotFoundException(`Documento ${uuid} no encontrado`);
    }

    return rows.map((row) => ({
      variantUuid: row.variant_uuid as string,
      productName: row.product_name as string,
      sku: row.sku,
      unit: row.unit as string,
      quantity: Number(row.quantity),
      receivedQuantity: Number(row.received_quantity),
      unitCost: Number(row.unit_cost),
      discountAmount: Number(row.discount_amount),
      taxAmount: Number(row.tax_amount),
      total: Number(row.total),
      batchNumber: row.batch_number,
      expirationDate: row.expiration_date
        ? new Date(row.expiration_date)
        : null,
      notes: row.notes,
    }));
  }

  /** El nombre del proveedor, que puede ser persona o negocio. */
  private supplierName(alias: string): string {
    return `coalesce(NULLIF(${alias}.business_name, ''),
                     NULLIF(btrim(concat_ws(' ', ${alias}.firstname, ${alias}.lastname)), ''),
                     'Sin nombre')`;
  }

  private userName(alias: string): string {
    return `NULLIF(btrim(concat_ws(' ', ${alias}.firstname, ${alias}.lastname)), '')`;
  }

  private unit(): string {
    return `coalesce(u.abbreviation, u.code, 'u')`;
  }
}
