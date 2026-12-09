import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { VatCreditSourceType } from '../../utils/enums';
import { isValidRuc, normalizeRuc } from '../../utils/ruc';
import { VatCreditAnnex, VatCreditAnnexRow } from '../models/vat-credit-annex';

const PURCHASE_DESCRIPTION = 'Compra de mercadería';
const EXPENSE_FALLBACK_DESCRIPTION = 'Gasto';

interface SourceRow {
  uuid: string;
  source_number: string;
  tax_id: string | null;
  name: string | null;
  document_number: string | null;
  description: string | null;
  issue_date: string;
  taxable_base: string;
  vat_amount: string;
}

const money = (value: unknown): number =>
  Math.round(Number(value ?? 0) * 100) / 100;

/**
 * Anexo «Crédito Fiscal IVA» de un mes: las compras y gastos `CREDITABLE`
 * (planilla oficial 1, columnas A-H), con sus totales. Solo lectura; el export
 * a Excel es el paso 5.
 *
 * El mes se toma de la fecha contable (`purchase_date` / `expense_date`), no de
 * la del papel, para que el anexo cuadre con el saldo de IVA acreditable del
 * mes en el mayor.
 */
@Injectable()
export class VatCreditAnnexService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async find(
    scope: TenantScope,
    year: number,
    month: number,
  ): Promise<VatCreditAnnex> {
    const storeId = this.singleStoreId(scope);
    const from = `${year}-${String(month).padStart(2, '0')}-01`;
    const nextYear = month === 12 ? year + 1 : year;
    const nextMonth = month === 12 ? 1 : month + 1;
    const to = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;

    const [purchases, expenses, nonCreditable, returned] = await Promise.all([
      this.purchaseRows(storeId, from, to),
      this.expenseRows(storeId, from, to),
      this.nonCreditableVat(storeId, from, to),
      this.returnedVat(storeId, from, to),
    ]);

    const rows = [
      ...purchases.map((row) =>
        this.toRow(row, VatCreditSourceType.PURCHASE, PURCHASE_DESCRIPTION),
      ),
      ...expenses.map((row) =>
        this.toRow(
          row,
          VatCreditSourceType.EXPENSE,
          EXPENSE_FALLBACK_DESCRIPTION,
        ),
      ),
    ].sort(
      (a, b) =>
        a.issueDate.localeCompare(b.issueDate) ||
        a.sourceNumber.localeCompare(b.sourceNumber),
    );

    return {
      year,
      month,
      rows,
      totalTaxableBase: money(rows.reduce((sum, r) => sum + r.taxableBase, 0)),
      totalVat: money(rows.reduce((sum, r) => sum + r.vatAmount, 0)),
      nonCreditableVat: nonCreditable,
      returnedVat: returned,
    };
  }

  private purchaseRows(
    storeId: number,
    from: string,
    to: string,
  ): Promise<SourceRow[]> {
    return this.dataSource.query<SourceRow[]>(
      `
      SELECT p.uuid::text AS uuid, p.purchase_number AS source_number,
             p.supplier_tax_id AS tax_id, p.supplier_name AS name,
             p.supplier_invoice_number AS document_number,
             NULL::text AS description,
             coalesce(p.supplier_invoice_date, p.purchase_date)::text AS issue_date,
             coalesce(l.base, 0) AS taxable_base, coalesce(l.vat, 0) AS vat_amount
        FROM purchases p
        LEFT JOIN LATERAL (
          SELECT sum(pi.subtotal) AS base, sum(pi.tax_amount) AS vat
            FROM purchase_items pi
           WHERE pi.purchase_id = p.id AND pi.tax_amount > 0
        ) l ON TRUE
       WHERE p.store_id = $1
         AND p.status NOT IN ('DRAFT', 'CANCELLED')
         AND p.vat_credit_status = 'CREDITABLE'
         AND p.purchase_date >= $2::date AND p.purchase_date < $3::date
      `,
      [storeId, from, to],
    );
  }

  private expenseRows(
    storeId: number,
    from: string,
    to: string,
  ): Promise<SourceRow[]> {
    return this.dataSource.query<SourceRow[]>(
      `
      SELECT x.uuid::text AS uuid, x.expense_number AS source_number,
             x.vendor_tax_id AS tax_id, x.vendor_name AS name,
             x.vendor_reference AS document_number,
             coalesce(NULLIF(btrim(x.description), ''), l.categories) AS description,
             coalesce(x.vendor_document_date, x.expense_date)::text AS issue_date,
             coalesce(l.base, 0) AS taxable_base, coalesce(l.vat, 0) AS vat_amount
        FROM expenses x
        LEFT JOIN LATERAL (
          SELECT sum(i.subtotal) FILTER (WHERE i.tax_amount > 0) AS base,
                 sum(i.tax_amount) AS vat,
                 string_agg(DISTINCT c.name, ', ') AS categories
            FROM expense_items i
            LEFT JOIN expense_categories c ON c.id = i.expense_category_id
           WHERE i.expense_id = x.id
        ) l ON TRUE
       WHERE x.store_id = $1
         AND x.deleted_at IS NULL
         AND x.status NOT IN ('DRAFT', 'CANCELLED')
         AND x.vat_credit_status = 'CREDITABLE'
         AND x.expense_date >= $2::date AND x.expense_date < $3::date
      `,
      [storeId, from, to],
    );
  }

  /** IVA del mes en compras y gastos que no son crédito fiscal. */
  private async nonCreditableVat(
    storeId: number,
    from: string,
    to: string,
  ): Promise<number> {
    const [row] = await this.dataSource.query<Array<{ vat: string }>>(
      `
      SELECT (
        SELECT coalesce(sum(p.tax_total), 0)
          FROM purchases p
         WHERE p.store_id = $1 AND p.status NOT IN ('DRAFT', 'CANCELLED')
           AND p.vat_credit_status <> 'CREDITABLE'
           AND p.purchase_date >= $2::date AND p.purchase_date < $3::date
      ) + (
        SELECT coalesce(sum(x.tax_total), 0)
          FROM expenses x
         WHERE x.store_id = $1 AND x.deleted_at IS NULL
           AND x.status NOT IN ('DRAFT', 'CANCELLED')
           AND x.vat_credit_status <> 'CREDITABLE'
           AND x.expense_date >= $2::date AND x.expense_date < $3::date
      ) AS vat
      `,
      [storeId, from, to],
    );
    return money(row?.vat);
  }

  /** IVA de las devoluciones de compra acreditables del mes (zona de la tienda). */
  private async returnedVat(
    storeId: number,
    from: string,
    to: string,
  ): Promise<number> {
    const [row] = await this.dataSource.query<Array<{ vat: string }>>(
      `
      SELECT coalesce(sum(r.tax_total), 0) AS vat
        FROM purchase_returns r
        JOIN stores s ON s.id = r.store_id
       WHERE r.store_id = $1
         AND r.status = 'COMPLETED'
         AND r.vat_credit_status = 'CREDITABLE'
         AND (coalesce(r.completed_at, r.created_at) AT TIME ZONE s.timezone)::date
             >= $2::date
         AND (coalesce(r.completed_at, r.created_at) AT TIME ZONE s.timezone)::date
             < $3::date
      `,
      [storeId, from, to],
    );
    return money(row?.vat);
  }

  private toRow(
    row: SourceRow,
    sourceType: VatCreditSourceType,
    fallbackDescription: string,
  ): VatCreditAnnexRow {
    const taxId = row.tax_id ? normalizeRuc(row.tax_id) : '';
    return {
      sourceType,
      sourceUuid: row.uuid,
      sourceNumber: row.source_number,
      supplierTaxId: row.tax_id,
      supplierName: row.name,
      documentNumber: row.document_number,
      description: row.description?.trim() || fallbackDescription,
      issueDate: row.issue_date,
      taxableBase: money(row.taxable_base),
      vatAmount: money(row.vat_amount),
      rowCode: null,
      isRucValid: taxId !== '' && isValidRuc(taxId),
      hasDocumentNumber: (row.document_number?.trim().length ?? 0) > 0,
    };
  }

  private singleStoreId(scope: TenantScope): number {
    if (!scope.requestedStoreId) {
      throw new BadRequestException('El anexo necesita una tienda concreta.');
    }
    return scope.requestedStoreId;
  }
}
