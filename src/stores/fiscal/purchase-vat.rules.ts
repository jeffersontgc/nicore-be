import { BadRequestException } from '@nestjs/common';

import {
  FiscalRegime,
  TaxClassification,
  VatCreditStatus,
} from '../../utils/enums';
import { isValidRuc, normalizeRuc } from '../../utils/ruc';

/** Tolerancia de redondeo por documento entre el cálculo y el papel (C$). */
export const MAX_VAT_ROUNDING_ADJUSTMENT = 1;

export const NO_VAT_TO_ADJUST_MESSAGE = 'No hay IVA que ajustar.';
export const ADJUSTMENT_MAKES_NEGATIVE_MESSAGE =
  'El ajuste deja el IVA de la línea en negativo.';

/** Un impuesto del catálogo, con lo que hace falta para calcular y congelar. */
export interface CatalogTax {
  taxId: number;
  uuid: string;
  name: string;
  rate: number;
  classification: TaxClassification;
}

/** Una fila de impuesto ya calculada para una línea. */
export interface LineTaxRow {
  taxId: number;
  name: string;
  rate: number;
  classification: TaxClassification;
  amount: number;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * IVA de una línea de compra o gasto: `round2(base × tasa)` por impuesto,
 * siempre sobre la base **sin IVA** (el papel del proveedor la trae aparte).
 */
export const computeLineTaxes = (
  base: number,
  taxes: CatalogTax[],
): LineTaxRow[] =>
  taxes.map((tax) => ({
    taxId: tax.taxId,
    name: tax.name,
    rate: tax.rate,
    classification: tax.classification,
    amount: round2(base * tax.rate),
  }));

/** Suma de los montos de una lista de filas de impuesto. */
export const sumTaxAmounts = (rows: LineTaxRow[]): number =>
  round2(rows.reduce((sum, row) => sum + row.amount, 0));

/**
 * Reparte el ajuste de redondeo: se suma a la fila `GRAVADO` de mayor monto
 * (en empate, la primera línea y la primera fila). Devuelve copias; no muta.
 *
 * Lanza si hay ajuste y no hay IVA gravado que ajustar, o si el ajuste deja
 * esa fila en negativo.
 */
export const allocateVatAdjustment = (
  lines: Array<{ taxes: LineTaxRow[] }>,
  adjustment: number,
): Array<{ taxes: LineTaxRow[] }> => {
  const copies = lines.map((line) => ({
    taxes: line.taxes.map((row) => ({ ...row })),
  }));
  if (adjustment === 0) return copies;

  let target: LineTaxRow | null = null;
  for (const line of copies) {
    for (const row of line.taxes) {
      if (
        row.classification === TaxClassification.GRAVADO &&
        row.amount > 0 &&
        (target === null || row.amount > target.amount)
      ) {
        target = row;
      }
    }
  }
  if (target === null) {
    throw new BadRequestException(NO_VAT_TO_ADJUST_MESSAGE);
  }

  const adjusted = round2(target.amount + adjustment);
  if (adjusted < 0) {
    throw new BadRequestException(ADJUSTMENT_MAKES_NEGATIVE_MESSAGE);
  }
  target.amount = adjusted;
  return copies;
};

export interface VatCreditInput {
  vatTotal: number;
  storeTaxEnabled: boolean;
  storeRegime: FiscalRegime | null;
  supplierRegime: FiscalRegime | null;
  supplierTaxId: string | null;
  documentNumber: string | null;
}

/**
 * ¿El IVA del documento es crédito fiscal? Precedencia: NO_VAT,
 * STORE_NOT_CREDITING, SUPPLIER_CUOTA_FIJA, NO_VALID_SUPPLIER_RUC,
 * MISSING_DOCUMENT_NUMBER, CREDITABLE. Régimen de proveedor nulo = no es
 * cuota fija.
 */
export const resolveVatCreditStatus = (
  input: VatCreditInput,
): VatCreditStatus => {
  if (input.vatTotal <= 0) return VatCreditStatus.NO_VAT;
  if (!input.storeTaxEnabled || input.storeRegime === FiscalRegime.CUOTA_FIJA) {
    return VatCreditStatus.STORE_NOT_CREDITING;
  }
  if (input.supplierRegime === FiscalRegime.CUOTA_FIJA) {
    return VatCreditStatus.SUPPLIER_CUOTA_FIJA;
  }
  const taxId = input.supplierTaxId ? normalizeRuc(input.supplierTaxId) : '';
  if (!taxId || !isValidRuc(taxId)) {
    return VatCreditStatus.NO_VALID_SUPPLIER_RUC;
  }
  if (!input.documentNumber || input.documentNumber.trim().length === 0) {
    return VatCreditStatus.MISSING_DOCUMENT_NUMBER;
  }
  return VatCreditStatus.CREDITABLE;
};

export interface ReturnVatCreditInput {
  vatTotal: number;
  storeTaxEnabled: boolean;
  storeRegime: FiscalRegime | null;
  supplierRegime: FiscalRegime | null;
  /** Estado de la compra original, si la devolución viene de una. */
  originalStatus: VatCreditStatus | null;
}

/**
 * Estado de crédito de una devolución de compra. Es una reversa: hereda el de
 * la compra original (si lo tenía) para que el IVA vuelva por donde entró; si
 * no, aplica solo las reglas de tienda y proveedor (sin RUC ni número).
 */
export const resolveReturnVatCreditStatus = (
  input: ReturnVatCreditInput,
): VatCreditStatus => {
  if (input.vatTotal <= 0) return VatCreditStatus.NO_VAT;
  if (input.originalStatus && input.originalStatus !== VatCreditStatus.NO_VAT) {
    return input.originalStatus;
  }
  if (!input.storeTaxEnabled || input.storeRegime === FiscalRegime.CUOTA_FIJA) {
    return VatCreditStatus.STORE_NOT_CREDITING;
  }
  if (input.supplierRegime === FiscalRegime.CUOTA_FIJA) {
    return VatCreditStatus.SUPPLIER_CUOTA_FIJA;
  }
  return VatCreditStatus.CREDITABLE;
};
