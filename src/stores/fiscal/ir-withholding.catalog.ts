/** Una retención IR en la fuente del catálogo de la DGI. */
export interface IrWithholdingCatalogEntry {
  code: string;
  concept: string;
  /** Alícuota en fracción (`0.02` = 2 %). */
  rate: number;
  /** Base mínima por factura; `null` = sin mínimo. */
  minimumBase: number | null;
  /** La tienda puede retener este código a un proveedor. */
  canWithhold: boolean;
  /** A la tienda le pueden retener este código (6b). */
  canReceive: boolean;
}

/**
 * Versión del catálogo. Las alícuotas son ley y valen igual para todas las
 * tiendas: por eso es una constante versionada y no una tabla editable. Cada
 * retención guarda un snapshot de código, concepto, alícuota y mínimo, así que
 * cambiar el catálogo nunca reescribe la historia. Cuando cambie el decreto se
 * agrega una versión nueva con su fecha de vigencia.
 */
export const IR_WITHHOLDING_CATALOG_VERSION = 'DMI-2019-03';
export const IR_WITHHOLDING_CATALOG_VALID_FROM = '2019-03-01';

/** Código que se propone cuando el proveedor no trae uno propio. */
export const DEFAULT_IR_WITHHOLDING_CODE = '22';

export const IR_WITHHOLDING_CATALOG: readonly IrWithholdingCatalogEntry[] = [
  {
    code: '21',
    concept: 'Ventas con tarjeta de crédito o débito',
    rate: 0.015,
    minimumBase: null,
    canWithhold: false,
    canReceive: true,
  },
  {
    code: '22',
    concept: 'Compra de bienes y servicios en general',
    rate: 0.02,
    minimumBase: 1000,
    canWithhold: true,
    canReceive: true,
  },
  {
    code: '23',
    concept: 'Construcción',
    rate: 0.02,
    minimumBase: 1000,
    canWithhold: true,
    canReceive: false,
  },
  {
    code: '24',
    concept: 'Alquileres como giro de negocio',
    rate: 0.02,
    minimumBase: 1000,
    canWithhold: true,
    canReceive: false,
  },
  {
    code: '25',
    concept: 'Bienes agropecuarios',
    rate: 0.03,
    minimumBase: null,
    canWithhold: true,
    canReceive: false,
  },
  {
    code: '26',
    concept: 'Madera en rollo',
    rate: 0.05,
    minimumBase: null,
    canWithhold: true,
    canReceive: false,
  },
  {
    code: '27',
    concept: 'Servicios profesionales o técnicos de personas naturales',
    rate: 0.1,
    minimumBase: null,
    canWithhold: true,
    canReceive: false,
  },
];

/** Busca un código del catálogo; `undefined` si no existe. */
export const findIrWithholdingCode = (
  code: string,
): IrWithholdingCatalogEntry | undefined =>
  IR_WITHHOLDING_CATALOG.find((entry) => entry.code === code);
