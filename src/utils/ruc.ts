import { BadRequestException } from '@nestjs/common';

import { TaxpayerPersonType } from './enums';

export const RUC_FORMAT_MESSAGE =
  'El RUC lleva 14 caracteres sin guiones: una letra y 13 números si es empresa, o los 13 números y la letra de la cédula si es persona.';

const RUC_PATTERN = /^([A-Z][0-9]{13}|[0-9]{13}[A-Z])$/;
const LEGAL_PERSON_PATTERN = /^[A-Z][0-9]{13}$/;
const NATURAL_PERSON_PATTERN = /^[0-9]{13}[A-Z]$/;
const RUC_NOISE_PATTERN = /[\s-]/g;

/** Mayúsculas y sin espacios ni guiones. */
export const normalizeRuc = (raw: string): string =>
  raw.replace(RUC_NOISE_PATTERN, '').toUpperCase();

/** Formato oficial de 14 caracteres (se espera el valor ya normalizado). */
export const isValidRuc = (value: string): boolean => RUC_PATTERN.test(value);

/** Letra inicial = jurídica, letra final = natural; si no, `null`. */
export const inferPersonTypeFromRuc = (
  value: string | null | undefined,
): TaxpayerPersonType | null => {
  if (!value) return null;
  const normalized = normalizeRuc(value);
  if (LEGAL_PERSON_PATTERN.test(normalized)) {
    return TaxpayerPersonType.JURIDICA;
  }
  if (NATURAL_PERSON_PATTERN.test(normalized)) {
    return TaxpayerPersonType.NATURAL;
  }
  return null;
};

export type TaxIdChange =
  { changed: false } | { changed: true; value: string | null };

/**
 * Decide qué hacer con un RUC entrante frente al guardado.
 *
 * - No vino: no se toca.
 * - Vino vacío: se borra.
 * - Vino con valor: se normaliza y solo si difiere del guardado normalizado se
 *   valida y se escribe. Así un valor legado inválido no bloquea editar otros
 *   campos.
 */
export const resolveTaxIdChange = (
  input: string | undefined,
  stored: string | null | undefined,
): TaxIdChange => {
  if (input === undefined) return { changed: false };
  const normalized = normalizeRuc(input.trim());
  if (normalized.length === 0) {
    return stored ? { changed: true, value: null } : { changed: false };
  }
  // Mismo RUC que el guardado (aunque esté escrito distinto o sea legado
  // inválido): no cambió, no se valida.
  if (stored && normalizeRuc(stored) === normalized) return { changed: false };
  if (!isValidRuc(normalized)) {
    throw new BadRequestException(RUC_FORMAT_MESSAGE);
  }
  return { changed: true, value: normalized };
};

/**
 * Para altas: vacío o ausente → `undefined`; con valor → normalizado y
 * validado (lanza `BadRequestException` si no cumple el formato).
 */
export const resolveTaxIdForCreate = (
  input: string | undefined,
): string | undefined => {
  const change = resolveTaxIdChange(input, null);
  return change.changed && change.value !== null ? change.value : undefined;
};
