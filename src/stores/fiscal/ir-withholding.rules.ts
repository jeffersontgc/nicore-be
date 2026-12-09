import { BadRequestException } from '@nestjs/common';

import {
  FiscalRegime,
  IrWithholdingDisabledReason,
  IrWithholdingSuggestion,
} from '../../utils/enums';
import {
  DEFAULT_IR_WITHHOLDING_CODE,
  findIrWithholdingCode,
  IrWithholdingCatalogEntry,
} from './ir-withholding.catalog';
import type { StoreFiscalProfile } from './fiscal-profile.types';

/**
 * Redondeo half-up a 2 decimales. El `EPSILON` evita que `20.005 * 100` quede
 * en `2000.4999…` y se redondee hacia abajo.
 */
export const roundHalfUp2 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

/** Monto de la retención: siempre `round2(base × alícuota)`, nunca se edita. */
export const calculateWithholdingAmount = (
  baseAmount: number,
  rate: number,
): number => roundHalfUp2(baseAmount * rate);

export const unknownWithholdingCodeMessage = (code: string): string =>
  `El código ${code} no es de retenciones que hace la tienda.`;

/** Busca un código que la tienda puede retener; lanza 400 si no. */
export const requireWithholdableCode = (
  code: string,
): IrWithholdingCatalogEntry => {
  const entry = findIrWithholdingCode(code);
  if (!entry || !entry.canWithhold) {
    throw new BadRequestException(unknownWithholdingCodeMessage(code));
  }
  return entry;
};

export interface StoreWithholdingAvailability {
  isEnabled: boolean;
  disabledReason: IrWithholdingDisabledReason | null;
}

/**
 * ¿Puede la tienda retener? Solo si es agente retenedor, de régimen GENERAL y
 * con RUC propio válido. La cuota fija no retiene.
 */
export const resolveStoreWithholdingAvailability = (
  profile: Pick<
    StoreFiscalProfile,
    'isWithholdingAgent' | 'fiscalRegime' | 'isTaxIdValid'
  >,
): StoreWithholdingAvailability => {
  if (!profile.isWithholdingAgent) {
    return {
      isEnabled: false,
      disabledReason: IrWithholdingDisabledReason.NOT_WITHHOLDING_AGENT,
    };
  }
  if (profile.fiscalRegime !== FiscalRegime.GENERAL) {
    return {
      isEnabled: false,
      disabledReason: IrWithholdingDisabledReason.NOT_GENERAL_REGIME,
    };
  }
  if (!profile.isTaxIdValid) {
    return {
      isEnabled: false,
      disabledReason: IrWithholdingDisabledReason.INVALID_STORE_RUC,
    };
  }
  return { isEnabled: true, disabledReason: null };
};

/** Texto del motivo, para «Tu tienda no está habilitada para retener: …». */
export const DISABLED_REASON_TEXT: Record<IrWithholdingDisabledReason, string> =
  {
    [IrWithholdingDisabledReason.NOT_WITHHOLDING_AGENT]:
      'no está marcada como agente retenedor',
    [IrWithholdingDisabledReason.NOT_GENERAL_REGIME]:
      'su régimen no es general',
    [IrWithholdingDisabledReason.INVALID_STORE_RUC]: 'su RUC no es válido',
  };

export interface ProposeWithholdingInput {
  supplierRegime: FiscalRegime | null;
  isSupplierExempt: boolean;
  supplierDefaultCode: string | null;
  /** RUC o cédula del retenido; vacío o nulo = no hay. */
  partyTaxId: string | null;
  /** Base sin IVA ni ISC del documento. */
  documentSubtotal: number;
  /** Código pedido; nulo = el del proveedor o `22`. */
  code?: string | null;
  /** Base pedida; nula = el subtotal del documento. */
  baseAmount?: number | null;
}

export interface WithholdingProposal {
  suggestion: IrWithholdingSuggestion;
  entry: IrWithholdingCatalogEntry;
  documentSubtotal: number;
  baseAmount: number;
  /**
   * `round2(base × alícuota)`: lo que se retendría si se aplica, también para
   * proveedor exento o cuota fija (que se puede forzar). 0 si falta RUC o la
   * base está bajo el mínimo.
   */
  amount: number;
  isBelowMinimum: boolean;
}

/** ¿La base queda por debajo del mínimo del código? Compara `base >= mínimo`. */
export const isBelowMinimum = (
  entry: IrWithholdingCatalogEntry,
  baseAmount: number,
): boolean => entry.minimumBase !== null && baseAmount < entry.minimumBase;

/**
 * Precalcula la retención de un documento. Precedencia de la sugerencia:
 * `MISSING_PARTY_ID`, `SUPPLIER_EXEMPT`, `SUPPLIER_CUOTA_FIJA`, `BELOW_MINIMUM`,
 * `APPLY`. Un proveedor de régimen nulo se trata como general: retener de menos
 * hace responsable al retenedor.
 *
 * Lanza 400 si el código no es de los que retiene la tienda o si la base pedida
 * es ≤ 0 o mayor que el subtotal del documento.
 */
export const proposeIrWithholding = (
  input: ProposeWithholdingInput,
): WithholdingProposal => {
  const entry = requireWithholdableCode(
    input.code || input.supplierDefaultCode || DEFAULT_IR_WITHHOLDING_CODE,
  );

  const documentSubtotal = roundHalfUp2(input.documentSubtotal);
  const baseAmount =
    input.baseAmount === null || input.baseAmount === undefined
      ? documentSubtotal
      : roundHalfUp2(input.baseAmount);
  if (baseAmount <= 0 || baseAmount > documentSubtotal) {
    throw new BadRequestException(
      'La base de la retención debe ser mayor que cero y no superar el subtotal del documento.',
    );
  }

  const suggestion = pickSuggestion(input, entry, baseAmount);
  const belowMinimum = isBelowMinimum(entry, baseAmount);
  const canWithhold =
    suggestion !== IrWithholdingSuggestion.MISSING_PARTY_ID && !belowMinimum;
  return {
    suggestion,
    entry,
    documentSubtotal,
    baseAmount,
    amount: canWithhold
      ? calculateWithholdingAmount(baseAmount, entry.rate)
      : 0,
    isBelowMinimum: belowMinimum,
  };
};

const pickSuggestion = (
  input: ProposeWithholdingInput,
  entry: IrWithholdingCatalogEntry,
  baseAmount: number,
): IrWithholdingSuggestion => {
  if (!input.partyTaxId || input.partyTaxId.trim().length === 0) {
    return IrWithholdingSuggestion.MISSING_PARTY_ID;
  }
  if (input.isSupplierExempt) return IrWithholdingSuggestion.SUPPLIER_EXEMPT;
  if (input.supplierRegime === FiscalRegime.CUOTA_FIJA) {
    return IrWithholdingSuggestion.SUPPLIER_CUOTA_FIJA;
  }
  if (isBelowMinimum(entry, baseAmount)) {
    return IrWithholdingSuggestion.BELOW_MINIMUM;
  }
  return IrWithholdingSuggestion.APPLY;
};
