import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import {
  DocumentType,
  FiscalRegime,
  SaleStatus,
  TaxClassification,
} from '../../utils/enums';
import {
  PosInvoicing,
  SaleDocument,
  SaleDocumentLine,
  SaleDocumentPayment,
  SaleDocumentTax,
} from '../models/sale-document';
import { InvoiceIssuerService } from './invoice-issuer.service';

const PAUSED_SALE_HAS_NO_DOCUMENT = 'Una venta pausada no tiene comprobante.';

const money = (value: unknown): number =>
  Math.round(Number(value ?? 0) * 100) / 100;

interface HeaderRow {
  id: string;
  uuid: string;
  document_type: DocumentType;
  sale_number: string;
  invoice_series: string | null;
  status: SaleStatus;
  cancellation_reason: string | null;
  issued_at: Date;
  credit_amount: string;
  currency_code: string;
  trade_name: string;
  legal_name: string | null;
  tax_id: string | null;
  address: string | null;
  phone: string | null;
  branch_name: string;
  fiscal_regime: FiscalRegime | null;
  customer_name: string | null;
  customer_tax_id: string | null;
  seller_name: string | null;
  subtotal: string;
  discount_total: string;
  tax_total: string;
  total: string;
  paid_total: string;
  change_total: string;
  dgi_authorization_number: string | null;
  dgi_authorization_date: string | null;
  notes: string | null;
}

interface LineRow {
  product_name: string;
  sku: string | null;
  quantity: string;
  unit_price: string;
  discount_amount: string;
  subtotal: string;
  tax_amount: string;
  total: string;
  tax_classification: TaxClassification;
}

interface TaxRow {
  tax_name: string;
  tax_rate: string;
  base: string;
  amount: string;
}

interface PaymentRow {
  method_name: string;
  amount: string;
  reference: string | null;
}

/**
 * Lecturas del comprobante: el documento fiscal de una venta y la
 * disponibilidad de facturar en una sucursal.
 *
 * Son cuatro consultas fijas por documento (encabezado, líneas, impuestos,
 * pagos): no crecen con el número de líneas.
 */
@Injectable()
export class SaleDocumentsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly invoiceIssuer: InvoiceIssuerService,
  ) {}

  async findPosInvoicing(
    scope: TenantScope,
    branchUuid: string,
  ): Promise<PosInvoicing> {
    const storeId = this.singleStoreId(scope);
    const [branch] = await this.dataSource.query<Array<{ id: string }>>(
      `SELECT id FROM store_branches
        WHERE uuid = $1 AND store_id = $2 AND deleted_at IS NULL`,
      [branchUuid, storeId],
    );
    if (!branch) {
      throw new NotFoundException(`Sucursal ${branchUuid} no encontrada`);
    }

    const state = await this.invoiceIssuer.resolve(
      this.dataSource.manager,
      storeId,
      Number(branch.id),
      { lock: false },
    );
    return {
      isAvailable: state.isAvailable,
      unavailableReason: state.unavailableReason,
      series: state.series,
      fiscalRegime: state.fiscalRegime,
      hasDgiAuthorization: state.dgiAuthorizationNumber !== null,
    };
  }

  async find(scope: TenantScope, uuid: string): Promise<SaleDocument> {
    const storeId = this.singleStoreId(scope);
    const header = await this.loadHeader(storeId, uuid);
    if (header.status === SaleStatus.DRAFT) {
      throw new BadRequestException(PAUSED_SALE_HAS_NO_DOCUMENT);
    }

    const saleId = Number(header.id);
    const [lines, taxes, payments] = await Promise.all([
      this.loadLines(saleId),
      this.loadTaxes(saleId),
      this.loadPayments(saleId),
    ]);

    const baseOf = (classification: TaxClassification): number =>
      money(
        lines
          .filter((l) => l.taxClassification === classification)
          .reduce((a, l) => a + l.subtotal, 0),
      );
    const taxableBase = baseOf(TaxClassification.GRAVADO);
    const zeroRatedBase = baseOf(TaxClassification.EXPORTACION);
    const exemptBase = baseOf(TaxClassification.EXENTO);
    const exoneratedBase = baseOf(TaxClassification.EXONERADO);
    const taxTotal = money(header.tax_total);
    const creditAmount = money(header.credit_amount);

    return {
      uuid: header.uuid,
      documentType: header.document_type,
      saleNumber: header.sale_number,
      invoiceSeries: header.invoice_series,
      status: header.status,
      isCancelled: header.status === SaleStatus.CANCELLED,
      cancellationReason: header.cancellation_reason,
      issuedAt: header.issued_at,
      isCreditSale: creditAmount > 0,
      currencyCode: header.currency_code,
      issuer: {
        tradeName: header.trade_name,
        legalName: header.legal_name,
        taxId: header.tax_id,
        address: header.address,
        phone: header.phone,
        branchName: header.branch_name,
        fiscalRegime: header.fiscal_regime,
      },
      customerName: header.customer_name,
      customerTaxId: header.customer_tax_id,
      sellerName: header.seller_name,
      lines,
      subtotal: money(header.subtotal),
      discountTotal: money(header.discount_total),
      taxableBase,
      zeroRatedBase,
      exemptBase,
      exoneratedBase,
      taxes,
      taxTotal,
      total: money(header.total),
      paidTotal: money(header.paid_total),
      changeTotal: money(header.change_total),
      creditAmount,
      payments,
      showsTaxBreakdown:
        taxTotal > 0 || header.fiscal_regime === FiscalRegime.GENERAL,
      dgiAuthorizationNumber: header.dgi_authorization_number,
      dgiAuthorizationDate: header.dgi_authorization_date,
      notes: header.notes,
    };
  }

  private async loadHeader(storeId: number, uuid: string): Promise<HeaderRow> {
    const [row] = await this.dataSource.query<HeaderRow[]>(
      `SELECT sa.id, sa.uuid, sa.document_type, sa.sale_number, sa.invoice_series,
              sa.status, sa.cancellation_reason,
              coalesce(sa.completed_at, sa.created_at) AS issued_at,
              sa.credit_amount, sa.currency_code,
              st.name AS trade_name, st.legal_name, st.tax_id,
              coalesce(b.address, st.address) AS address,
              coalesce(b.phone, st.phone) AS phone,
              b.name AS branch_name, st.fiscal_regime,
              sa.customer_name, sa.customer_tax_id,
              NULLIF(btrim(concat_ws(' ', u.firstname, u.lastname)), '') AS seller_name,
              sa.subtotal, sa.discount_total, sa.tax_total, sa.total,
              sa.paid_total, sa.change_total,
              sa.dgi_authorization_number,
              sa.dgi_authorization_date::text AS dgi_authorization_date,
              sa.notes
         FROM sales sa
         JOIN stores st ON st.id = sa.store_id
         JOIN store_branches b ON b.id = sa.store_branch_id
         LEFT JOIN users u ON u.id = sa.created_by
        WHERE sa.uuid = $1 AND sa.store_id = $2`,
      [uuid, storeId],
    );
    if (!row) throw new NotFoundException(`Venta ${uuid} no encontrada`);
    return row;
  }

  private async loadLines(saleId: number): Promise<SaleDocumentLine[]> {
    const rows = await this.dataSource.query<LineRow[]>(
      `SELECT si.product_name, si.sku, si.quantity, si.unit_price,
              si.discount_amount, si.subtotal, si.tax_amount, si.total,
              -- Precedencia GRAVADO > EXPORTACION > EXONERADO > EXENTO; sin filas
              -- de impuesto la línea es EXENTO.
              coalesce(
                (SELECT CASE
                          WHEN bool_or(t.tax_classification = 'GRAVADO') THEN 'GRAVADO'
                          WHEN bool_or(t.tax_classification = 'EXPORTACION') THEN 'EXPORTACION'
                          WHEN bool_or(t.tax_classification = 'EXONERADO') THEN 'EXONERADO'
                          ELSE 'EXENTO'
                        END
                   FROM sale_item_taxes t WHERE t.sale_item_id = si.id),
                'EXENTO'
              ) AS tax_classification
         FROM sale_items si
        WHERE si.sale_id = $1
        ORDER BY si.id`,
      [saleId],
    );
    return rows.map((r) => ({
      description: r.product_name,
      sku: r.sku,
      quantity: Number(r.quantity),
      unitPrice: money(r.unit_price),
      discountAmount: money(r.discount_amount),
      subtotal: money(r.subtotal),
      taxAmount: money(r.tax_amount),
      total: money(r.total),
      isTaxed: r.tax_classification === TaxClassification.GRAVADO,
      taxClassification: r.tax_classification,
    }));
  }

  private async loadTaxes(saleId: number): Promise<SaleDocumentTax[]> {
    const rows = await this.dataSource.query<TaxRow[]>(
      `SELECT t.tax_name, t.tax_rate,
              sum(si.subtotal) AS base, sum(t.tax_amount) AS amount
         FROM sale_item_taxes t
         JOIN sale_items si ON si.id = t.sale_item_id
        WHERE si.sale_id = $1 AND t.tax_classification = 'GRAVADO'
        GROUP BY t.tax_name, t.tax_rate
        ORDER BY t.tax_name, t.tax_rate`,
      [saleId],
    );
    return rows.map((r) => ({
      name: r.tax_name,
      rate: Number(r.tax_rate),
      base: money(r.base),
      amount: money(r.amount),
    }));
  }

  private async loadPayments(saleId: number): Promise<SaleDocumentPayment[]> {
    const rows = await this.dataSource.query<PaymentRow[]>(
      `SELECT pm.name AS method_name, p.amount, p.reference
         FROM sale_payments p
         JOIN payment_methods pm ON pm.id = p.payment_method_id
        WHERE p.sale_id = $1
        ORDER BY p.id`,
      [saleId],
    );
    return rows.map((r) => ({
      methodName: r.method_name,
      amount: money(r.amount),
      reference: r.reference,
    }));
  }

  private singleStoreId(scope: TenantScope): number {
    if (!scope.requestedStoreId) {
      throw new BadRequestException(
        'El comprobante necesita una tienda concreta',
      );
    }
    return scope.requestedStoreId;
  }
}
