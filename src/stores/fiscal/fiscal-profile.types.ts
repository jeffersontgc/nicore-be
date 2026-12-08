import {
  FiscalRegime,
  TaxpayerPersonType,
  TaxpayerSize,
} from '../../utils/enums';

/**
 * El perfil fiscal de una tienda tal como lo consultan los módulos que
 * dependen del régimen (factura, IVA, liquidación, retenciones). No es un tipo
 * GraphQL.
 */
export interface StoreFiscalProfile {
  storeId: number;
  legalName: string | null;
  taxId: string | null;
  isTaxIdValid: boolean;
  fiscalRegime: FiscalRegime | null;
  personType: TaxpayerPersonType | null;
  taxpayerSize: TaxpayerSize;
  isWithholdingAgent: boolean;
  municipality: string | null;
  /** `YYYY-MM-DD` o `null`. */
  operationsStartedOn: string | null;
  taxEnabled: boolean;
  timezone: string;
}
