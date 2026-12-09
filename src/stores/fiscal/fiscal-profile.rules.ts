import {
  FiscalRegime,
  TaxpayerPersonType,
  TaxpayerSize,
} from '../../utils/enums';
import type { StoreFiscalProfile } from './fiscal-profile.types';

/** Tasa del pago mínimo definitivo (PMD) por categoría. */
export const PMD_RATE_BY_SIZE: Record<TaxpayerSize, number> = {
  [TaxpayerSize.GRANDE]: 0.03,
  [TaxpayerSize.PRINCIPAL]: 0.02,
  [TaxpayerSize.RESTO]: 0.01,
};

/** Años fiscales (enero-diciembre) de exención del PMD, contando el de inicio. */
export const PMD_EXEMPT_FISCAL_YEARS = 3;

export const FISCAL_INCOHERENCE_MESSAGES = {
  R1: 'La cuota fija es solo para personas naturales.',
  R2: 'En cuota fija no se retiene: desmarcá agente retenedor.',
  R3: 'Tu tienda cobra IVA y en cuota fija no se traslada. Pedile a Nicore que lo apague antes de cambiar el régimen.',
  R4: 'En cuota fija la categoría es «Demás contribuyentes».',
} as const;

/** Estado final de la tienda sobre el que se evalúa la coherencia. */
export interface FiscalState {
  fiscalRegime: FiscalRegime | null;
  personType: TaxpayerPersonType | null;
  taxpayerSize: TaxpayerSize;
  isWithholdingAgent: boolean;
  taxEnabled: boolean;
}

const yearOf = (isoDate: string): number => Number(isoDate.slice(0, 4));

/**
 * Exento si el año fiscal del período dista menos de 3 del año de inicio de
 * operaciones. Sin fecha de inicio no hay exención (conservador: omitir el PMD
 * es infracción, pagar de más se corrige).
 */
export const isPmdExempt = (
  operationsStartedOn: string | null,
  periodDate: string,
): boolean => {
  if (!operationsStartedOn) return false;
  return (
    yearOf(periodDate) - yearOf(operationsStartedOn) < PMD_EXEMPT_FISCAL_YEARS
  );
};

/**
 * Último día (`YYYY-12-31`) en que el PMD está exento, o `null` sin fecha de
 * inicio. Misma regla que `isPmdExempt`, solo la hace visible.
 */
export const pmdExemptUntil = (
  operationsStartedOn: string | null,
): string | null => {
  if (!operationsStartedOn) return null;
  return `${yearOf(operationsStartedOn) + PMD_EXEMPT_FISCAL_YEARS - 1}-12-31`;
};

/**
 * Tasa de PMD efectiva para el período: `null` si el régimen no es `GENERAL`
 * (cuota fija no lo paga; sin declarar es desconocido), `0` si está exento.
 */
export const effectivePmdRate = (
  profile: Pick<
    StoreFiscalProfile,
    'fiscalRegime' | 'taxpayerSize' | 'operationsStartedOn'
  >,
  periodDate: string,
): number | null => {
  if (profile.fiscalRegime !== FiscalRegime.GENERAL) return null;
  if (isPmdExempt(profile.operationsStartedOn, periodDate)) return 0;
  return PMD_RATE_BY_SIZE[profile.taxpayerSize];
};

/** Reglas R1-R4. Devuelve el mensaje de la primera que se rompe, o `null`. */
export const findFiscalIncoherence = (state: FiscalState): string | null => {
  if (state.fiscalRegime !== FiscalRegime.CUOTA_FIJA) return null;
  if (state.personType !== TaxpayerPersonType.NATURAL) {
    return FISCAL_INCOHERENCE_MESSAGES.R1;
  }
  if (state.isWithholdingAgent) return FISCAL_INCOHERENCE_MESSAGES.R2;
  if (state.taxEnabled) return FISCAL_INCOHERENCE_MESSAGES.R3;
  if (state.taxpayerSize !== TaxpayerSize.RESTO) {
    return FISCAL_INCOHERENCE_MESSAGES.R4;
  }
  return null;
};

/** Fecha de hoy (`YYYY-MM-DD`) en la zona horaria IANA indicada. */
export const todayInTimeZone = (
  timeZone: string,
  now: Date = new Date(),
): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
