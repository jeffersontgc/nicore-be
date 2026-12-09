import { Injectable } from '@nestjs/common';
import { Workbook } from 'exceljs';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { normalizeRuc } from '../../utils/ruc';
import { sanitizeDgiName } from '../dgi-text';
import { VAT_CREDIT_ANNEX_LAYOUT as LAYOUT } from '../layouts/vat-credit-annex.layout';
import { GeneratedFile } from '../models/generated-file';
import { VatCreditAnnexRow } from '../models/vat-credit-annex';
import { VatCreditAnnexService } from './vat-credit-annex.service';

const COLUMN_DATE = 5;
const COLUMN_BASE = 6;
const COLUMN_VAT = 7;

const isFlagged = (row: VatCreditAnnexRow): boolean =>
  !row.isRucValid || !row.hasDocumentNumber;

/** Convierte `YYYY-MM-DD` en fecha de Excel sin pasar por la zona horaria. */
const toExcelDate = (isoDate: string): Date => {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};

/**
 * Archivo .xlsx del anexo «Crédito Fiscal IVA» con el layout de la plantilla
 * DGI. Las filas con datos dudosos se incluyen resaltadas: omitirlas perdería
 * crédito en silencio.
 */
@Injectable()
export class VatCreditAnnexFileService {
  constructor(private readonly vatCreditAnnex: VatCreditAnnexService) {}

  async generate(
    scope: TenantScope,
    year: number,
    month: number,
  ): Promise<GeneratedFile> {
    const annex = await this.vatCreditAnnex.find(scope, year, month);

    const workbook = new Workbook();
    const sheet = workbook.addWorksheet(LAYOUT.sheetName);
    sheet.addRow([...LAYOUT.headers]);
    sheet.getColumn(COLUMN_DATE).numFmt = LAYOUT.dateFormat;
    sheet.getColumn(COLUMN_BASE).numFmt = LAYOUT.amountFormat;
    sheet.getColumn(COLUMN_VAT).numFmt = LAYOUT.amountFormat;

    let flaggedRowCount = 0;
    for (const row of annex.rows) {
      const excelRow = sheet.addRow([
        row.supplierTaxId ? normalizeRuc(row.supplierTaxId) : '',
        sanitizeDgiName(row.supplierName),
        row.documentNumber ?? '',
        row.description.trim(),
        toExcelDate(row.issueDate),
        row.taxableBase,
        row.vatAmount,
        '',
      ]);
      if (isFlagged(row)) {
        flaggedRowCount += 1;
        excelRow.eachCell({ includeEmpty: true }, (cell) => {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: LAYOUT.flaggedRowColor },
          };
        });
      }
    }

    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    return {
      fileName: `credito-fiscal-iva-${year}-${String(month).padStart(2, '0')}.xlsx`,
      mimeType: LAYOUT.mimeType,
      contentBase64: buffer.toString('base64'),
      rowCount: annex.rows.length,
      flaggedRowCount,
      layoutVersion: LAYOUT.version,
    };
  }
}
