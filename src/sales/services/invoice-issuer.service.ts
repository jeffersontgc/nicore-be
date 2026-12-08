import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { FiscalRegime } from '../../utils/enums';
import { isValidRuc, normalizeRuc } from '../../utils/ruc';

export const INVOICE_ERROR_NO_REGIME =
  'Para facturar, declará el régimen fiscal de la tienda en Configuración › Perfil fiscal.';
export const INVOICE_ERROR_NO_TAX_ID =
  'Para facturar, la tienda necesita un RUC válido en Configuración › Datos de la tienda.';
export const INVOICE_ERROR_NO_LEGAL_NAME =
  'Para facturar, escribí la razón social de la tienda en Configuración › Datos de la tienda.';
export const INVOICE_ERROR_NO_SERIES =
  'Esta sucursal no tiene serie de facturación. Configurala en Configuración › Sucursales.';

/** Estado de facturación de una sucursal: lo que el POS y el cobro consultan. */
export interface InvoiceIssuerState {
  isAvailable: boolean;
  unavailableReason: string | null;
  series: string | null;
  fiscalRegime: FiscalRegime | null;
  dgiAuthorizationNumber: string | null;
  dgiAuthorizationDate: string | null;
}

interface IssuerRow {
  fiscal_regime: FiscalRegime | null;
  tax_id: string | null;
  legal_name: string | null;
  invoice_series: string | null;
  dgi_authorization_number: string | null;
  dgi_authorization_date: string | null;
}

/**
 * Decide si una sucursal puede emitir factura.
 *
 * Una sola regla para el POS (`posInvoicing`) y para el cobro, de modo que lo
 * que el mostrador ofrece sea exactamente lo que el servidor acepta. Recibe el
 * `EntityManager` para poder leer dentro de la transacción de la venta, con
 * `FOR SHARE` sobre la sucursal: así nadie cambia la serie entre que se lee y
 * que se reserva el número (ver `BranchesService.update`).
 */
@Injectable()
export class InvoiceIssuerService {
  async resolve(
    manager: EntityManager,
    storeId: number,
    branchId: number,
    options: { lock: boolean },
  ): Promise<InvoiceIssuerState> {
    const [row] = await manager.query<IssuerRow[]>(
      `SELECT s.fiscal_regime, s.tax_id, s.legal_name,
              b.invoice_series, b.dgi_authorization_number,
              b.dgi_authorization_date::text AS dgi_authorization_date
         FROM store_branches b
         JOIN stores s ON s.id = b.store_id
        WHERE b.id = $1 AND b.store_id = $2
        ${options.lock ? 'FOR SHARE OF b' : ''}`,
      [branchId, storeId],
    );

    if (!row) {
      throw new BadRequestException(INVOICE_ERROR_NO_SERIES);
    }

    const unavailableReason = this.findReason(row);
    return {
      isAvailable: unavailableReason === null,
      unavailableReason,
      series: row.invoice_series,
      fiscalRegime: row.fiscal_regime,
      dgiAuthorizationNumber: row.dgi_authorization_number,
      dgiAuthorizationDate: row.dgi_authorization_date,
    };
  }

  /** Orden de los motivos: E1, E2, E3, E4. */
  private findReason(row: IssuerRow): string | null {
    if (!row.fiscal_regime) return INVOICE_ERROR_NO_REGIME;
    if (!row.tax_id || !isValidRuc(normalizeRuc(row.tax_id))) {
      return INVOICE_ERROR_NO_TAX_ID;
    }
    if (!row.legal_name?.trim()) return INVOICE_ERROR_NO_LEGAL_NAME;
    if (!row.invoice_series) return INVOICE_ERROR_NO_SERIES;
    return null;
  }
}
