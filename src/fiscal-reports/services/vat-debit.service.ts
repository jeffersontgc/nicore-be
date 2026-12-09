import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TaxClassification } from '../../utils/enums';
import { money } from '../money';

export interface VatDebitLine {
  classification: TaxClassification;
  salesBase: number;
  returnsBase: number;
  netBase: number;
  salesVat: number;
  returnsVat: number;
  netVat: number;
}

export interface VatDebit {
  lines: VatDebitLine[];
  saleCount: number;
  saleReturnCount: number;
  debitVat: number;
}

interface ClassifiedRow {
  classification: TaxClassification;
  base: string;
  vat: string;
}

interface CountRow {
  total: string;
}

const CLASSIFICATION_ORDER: TaxClassification[] = [
  TaxClassification.GRAVADO,
  TaxClassification.EXENTO,
  TaxClassification.EXONERADO,
  TaxClassification.EXPORTACION,
];

// Precedencia GRAVADO > EXPORTACION > EXONERADO > EXENTO; sin filas de impuesto
// la línea es EXENTO. Misma regla que `SaleDocumentsService.loadLines`.
const LINE_CLASSIFICATION_LATERAL = `
  CROSS JOIN LATERAL (
    SELECT coalesce(
             CASE
               WHEN bool_or(t.tax_classification = 'GRAVADO') THEN 'GRAVADO'
               WHEN bool_or(t.tax_classification = 'EXPORTACION') THEN 'EXPORTACION'
               WHEN bool_or(t.tax_classification = 'EXONERADO') THEN 'EXONERADO'
               ELSE 'EXENTO'
             END,
             'EXENTO'
           ) AS classification,
           coalesce(sum(t.tax_amount) FILTER (WHERE t.tax_classification = 'GRAVADO'), 0) AS vat
      FROM sale_item_taxes t
     WHERE t.sale_item_id = si.id
  ) cls`;

// Zona de la sucursal con respaldo en la de la tienda (igual que el checkout).
const LOCAL_ZONE = `coalesce(NULLIF(bs.timezone, ''), st.timezone)`;

/**
 * Débito fiscal del mes: ventas vigentes menos devoluciones de venta, por
 * clasificación. El mes se toma en la zona horaria de la sucursal.
 */
@Injectable()
export class VatDebitService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async find(storeId: number, from: string, to: string): Promise<VatDebit> {
    const [sales, returns, saleCount, returnCount] = await Promise.all([
      this.salesByClassification(storeId, from, to),
      this.returnsByClassification(storeId, from, to),
      this.countSales(storeId, from, to),
      this.countReturns(storeId, from, to),
    ]);

    const lines = CLASSIFICATION_ORDER.map((classification) => {
      const sold = sales.find((r) => r.classification === classification);
      const returned = returns.find((r) => r.classification === classification);
      const salesBase = money(sold?.base);
      const returnsBase = money(returned?.base);
      const salesVat = money(sold?.vat);
      const returnsVat = money(returned?.vat);
      return {
        classification,
        salesBase,
        returnsBase,
        netBase: money(salesBase - returnsBase),
        salesVat,
        returnsVat,
        netVat: money(salesVat - returnsVat),
      };
    });

    return {
      lines,
      saleCount,
      saleReturnCount: returnCount,
      debitVat: money(lines.reduce((sum, line) => sum + line.netVat, 0)),
    };
  }

  private salesByClassification(
    storeId: number,
    from: string,
    to: string,
  ): Promise<ClassifiedRow[]> {
    return this.dataSource.query<ClassifiedRow[]>(
      `
      SELECT cls.classification, sum(si.subtotal) AS base, sum(cls.vat) AS vat
        FROM sales sa
        JOIN stores st ON st.id = sa.store_id
        LEFT JOIN branch_settings bs ON bs.store_branch_id = sa.store_branch_id
        JOIN sale_items si ON si.sale_id = sa.id
        ${LINE_CLASSIFICATION_LATERAL}
       WHERE sa.store_id = $1
         AND sa.status NOT IN ('DRAFT', 'CANCELLED')
         AND (coalesce(sa.completed_at, sa.created_at) AT TIME ZONE ${LOCAL_ZONE})::date
             >= $2::date
         AND (coalesce(sa.completed_at, sa.created_at) AT TIME ZONE ${LOCAL_ZONE})::date
             < $3::date
       GROUP BY cls.classification
      `,
      [storeId, from, to],
    );
  }

  private returnsByClassification(
    storeId: number,
    from: string,
    to: string,
  ): Promise<ClassifiedRow[]> {
    return this.dataSource.query<ClassifiedRow[]>(
      `
      SELECT cls.classification, sum(ri.subtotal) AS base,
             coalesce(sum(ri.tax_amount) FILTER (WHERE cls.classification = 'GRAVADO'), 0) AS vat
        FROM sale_returns r
        JOIN stores st ON st.id = r.store_id
        LEFT JOIN branch_settings bs ON bs.store_branch_id = r.store_branch_id
        JOIN sale_return_items ri ON ri.return_id = r.id
        JOIN sale_items si ON si.id = ri.sale_item_id
        ${LINE_CLASSIFICATION_LATERAL}
       WHERE r.store_id = $1
         AND r.status = 'COMPLETED'
         AND (r.created_at AT TIME ZONE ${LOCAL_ZONE})::date >= $2::date
         AND (r.created_at AT TIME ZONE ${LOCAL_ZONE})::date < $3::date
       GROUP BY cls.classification
      `,
      [storeId, from, to],
    );
  }

  private async countSales(
    storeId: number,
    from: string,
    to: string,
  ): Promise<number> {
    const [row] = await this.dataSource.query<CountRow[]>(
      `
      SELECT count(*) AS total
        FROM sales sa
        JOIN stores st ON st.id = sa.store_id
        LEFT JOIN branch_settings bs ON bs.store_branch_id = sa.store_branch_id
       WHERE sa.store_id = $1
         AND sa.status NOT IN ('DRAFT', 'CANCELLED')
         AND (coalesce(sa.completed_at, sa.created_at) AT TIME ZONE ${LOCAL_ZONE})::date
             >= $2::date
         AND (coalesce(sa.completed_at, sa.created_at) AT TIME ZONE ${LOCAL_ZONE})::date
             < $3::date
      `,
      [storeId, from, to],
    );
    return Number(row?.total ?? 0);
  }

  private async countReturns(
    storeId: number,
    from: string,
    to: string,
  ): Promise<number> {
    const [row] = await this.dataSource.query<CountRow[]>(
      `
      SELECT count(*) AS total
        FROM sale_returns r
        JOIN stores st ON st.id = r.store_id
        LEFT JOIN branch_settings bs ON bs.store_branch_id = r.store_branch_id
       WHERE r.store_id = $1
         AND r.status = 'COMPLETED'
         AND (r.created_at AT TIME ZONE ${LOCAL_ZONE})::date >= $2::date
         AND (r.created_at AT TIME ZONE ${LOCAL_ZONE})::date < $3::date
      `,
      [storeId, from, to],
    );
    return Number(row?.total ?? 0);
  }
}
