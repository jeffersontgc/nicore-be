import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { FiscalRegime } from '../../utils/enums';
import { RUC_FORMAT_MESSAGE, isValidRuc, normalizeRuc } from '../../utils/ruc';

export const VENDOR_NAME_REQUIRED_MESSAGE =
  'Para registrar el RUC del proveedor hace falta su nombre o razón social.';
export const VENDOR_DATE_AFTER_EXPENSE_MESSAGE =
  'La fecha del documento no puede ser posterior a la del gasto.';
export const ADJUSTMENT_NEEDS_LINES_MESSAGE =
  'El ajuste de IVA va junto con las líneas.';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}/;

/** Lo que el IVA de un gasto necesita saber de la tienda. */
export interface StoreVatContext {
  taxEnabled: boolean;
  regime: FiscalRegime | null;
}

/** Lo que el IVA de un gasto necesita saber del proveedor de la ficha. */
export interface SupplierVatInfo {
  legalName: string | null;
  taxId: string | null;
  regime: FiscalRegime | null;
}

export const loadStoreVatContext = async (
  manager: EntityManager,
  storeId: number,
): Promise<StoreVatContext> => {
  const [row] = await manager.query<
    Array<{ tax_enabled: boolean; fiscal_regime: FiscalRegime | null }>
  >(
    `SELECT coalesce(cfg.tax_enabled, false) AS tax_enabled, s.fiscal_regime
       FROM stores s
       LEFT JOIN store_settings cfg ON cfg.store_id = s.id
      WHERE s.id = $1`,
    [storeId],
  );
  return {
    taxEnabled: row?.tax_enabled ?? false,
    regime: row?.fiscal_regime ?? null,
  };
};

export const loadSupplierVatInfo = async (
  manager: EntityManager,
  supplierId: number,
): Promise<SupplierVatInfo> => {
  const [row] = await manager.query<
    Array<{
      name: string | null;
      tax_id: string | null;
      fiscal_regime: FiscalRegime | null;
    }>
  >(
    `SELECT COALESCE(
              NULLIF(btrim(business_name), ''),
              NULLIF(btrim(concat_ws(' ', firstname, lastname)), '')
            ) AS name,
            tax_id, fiscal_regime
       FROM suppliers WHERE id = $1`,
    [supplierId],
  );
  return {
    legalName: row?.name ?? null,
    taxId: row?.tax_id ?? null,
    regime: row?.fiscal_regime ?? null,
  };
};

export interface VendorSnapshotInput {
  /** `undefined` = no vino; `''` = borrar. */
  typedTaxId: string | undefined;
  typedName: string | undefined;
  storedTaxId: string | null;
  storedName: string | null;
  /** Si cambió el proveedor, lo copiado del anterior no se conserva. */
  hasSupplierChanged: boolean;
  supplier: SupplierVatInfo | null;
}

/**
 * RUC y nombre del emisor que se congelan en el gasto. Lo tecleado manda; si no
 * se tecleó, se conserva lo guardado y, si no hay, se copia de la ficha del
 * proveedor.
 */
export const resolveVendorSnapshot = (
  input: VendorSnapshotInput,
): { taxId: string | null; name: string | null } => {
  let taxId = input.hasSupplierChanged ? null : input.storedTaxId;
  let name = input.hasSupplierChanged ? null : input.storedName;
  let hasTypedTaxId = false;

  if (input.typedTaxId !== undefined) {
    const normalized = normalizeRuc(input.typedTaxId.trim());
    if (normalized === '') {
      taxId = null;
    } else if (
      input.storedTaxId &&
      normalizeRuc(input.storedTaxId) === normalized
    ) {
      // Mismo RUC que el guardado (aunque sea legado inválido): no se revalida.
      taxId = input.storedTaxId;
    } else {
      if (!isValidRuc(normalized)) {
        throw new BadRequestException(RUC_FORMAT_MESSAGE);
      }
      taxId = normalized;
      hasTypedTaxId = true;
    }
  }

  if (input.typedName !== undefined) {
    name = input.typedName.trim() || null;
  }

  if (taxId === null) taxId = input.supplier?.taxId ?? null;
  if (name === null) name = input.supplier?.legalName ?? null;

  if (hasTypedTaxId && name === null) {
    throw new BadRequestException(VENDOR_NAME_REQUIRED_MESSAGE);
  }
  return { taxId, name };
};

/**
 * Fecha del papel que se guarda: vacía → `null` (vale la del gasto). Lanza si
 * es posterior a la fecha del gasto.
 */
export const resolveVendorDocumentDate = (
  raw: string | null,
  expenseDate: string,
): string | null => {
  const trimmed = raw?.trim() ?? '';
  if (trimmed === '') return null;
  if (!ISO_DATE_PATTERN.test(trimmed)) {
    throw new BadRequestException('La fecha del documento no es válida.');
  }
  const date = trimmed.slice(0, 10);
  if (date > expenseDate.slice(0, 10)) {
    throw new BadRequestException(VENDOR_DATE_AFTER_EXPENSE_MESSAGE);
  }
  return date;
};
