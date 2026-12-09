import { BadRequestException } from '@nestjs/common';

import {
  FiscalRegime,
  TaxClassification,
  VatCreditStatus,
} from '../../utils/enums';
import {
  ADJUSTMENT_MAKES_NEGATIVE_MESSAGE,
  allocateVatAdjustment,
  CatalogTax,
  computeLineTaxes,
  LineTaxRow,
  NO_VAT_TO_ADJUST_MESSAGE,
  resolveReturnVatCreditStatus,
  resolveVatCreditStatus,
  sumTaxAmounts,
  VatCreditInput,
} from './purchase-vat.rules';

const IVA: CatalogTax = {
  taxId: 1,
  uuid: 'iva',
  name: 'IVA 15%',
  rate: 0.15,
  classification: TaxClassification.GRAVADO,
};
const EXENTO: CatalogTax = {
  taxId: 2,
  uuid: 'exento',
  name: 'Exento',
  rate: 0,
  classification: TaxClassification.EXENTO,
};

const row = (
  amount: number,
  classification = TaxClassification.GRAVADO,
): LineTaxRow => ({
  taxId: 1,
  name: 'IVA',
  rate: 0.15,
  classification,
  amount,
});

describe('computeLineTaxes', () => {
  it('100 al 15 % = 15,00 con snapshot de nombre, tasa y tipo', () => {
    expect(computeLineTaxes(100, [IVA])).toEqual([
      {
        taxId: 1,
        name: 'IVA 15%',
        rate: 0.15,
        classification: TaxClassification.GRAVADO,
        amount: 15,
      },
    ]);
  });

  it('redondea a dos decimales: base 33,33 → 5,00', () => {
    expect(computeLineTaxes(33.33, [IVA])[0].amount).toBe(5);
  });

  it('dos impuestos suman por fila', () => {
    const extra: CatalogTax = { ...IVA, taxId: 3, rate: 0.01, name: 'Otro' };
    const rows = computeLineTaxes(200, [IVA, extra]);
    expect(rows.map((r) => r.amount)).toEqual([30, 2]);
    expect(sumTaxAmounts(rows)).toBe(32);
  });

  it('tasa 0 (exento) deja una fila con monto 0', () => {
    expect(computeLineTaxes(100, [EXENTO])).toEqual([
      expect.objectContaining({ amount: 0, classification: 'EXENTO' }),
    ]);
  });

  it('sin impuestos no hay filas', () => {
    expect(computeLineTaxes(100, [])).toEqual([]);
  });
});

describe('allocateVatAdjustment', () => {
  it('sin ajuste devuelve copias iguales', () => {
    const lines = [{ taxes: [row(10)] }];
    const result = allocateVatAdjustment(lines, 0);
    expect(result).toEqual(lines);
    expect(result[0].taxes[0]).not.toBe(lines[0].taxes[0]);
  });

  it('suma el ajuste a la fila gravada de mayor monto y no muta la entrada', () => {
    const lines = [{ taxes: [row(5)] }, { taxes: [row(15)] }];
    const result = allocateVatAdjustment(lines, 0.03);
    expect(result[1].taxes[0].amount).toBe(15.03);
    expect(result[0].taxes[0].amount).toBe(5);
    expect(lines[1].taxes[0].amount).toBe(15);
  });

  it('en empate se queda con la primera línea', () => {
    const result = allocateVatAdjustment(
      [{ taxes: [row(10)] }, { taxes: [row(10)] }],
      -0.02,
    );
    expect(result[0].taxes[0].amount).toBe(9.98);
    expect(result[1].taxes[0].amount).toBe(10);
  });

  it('ignora las filas no gravadas aunque tengan monto mayor', () => {
    const lines = [
      { taxes: [row(50, TaxClassification.EXONERADO)] },
      { taxes: [row(5)] },
    ];
    const result = allocateVatAdjustment(lines, 0.01);
    expect(result[1].taxes[0].amount).toBe(5.01);
  });

  it('con IVA 0 lanza «No hay IVA que ajustar»', () => {
    expect(() =>
      allocateVatAdjustment([{ taxes: [row(0)] }, { taxes: [] }], 0.5),
    ).toThrow(new BadRequestException(NO_VAT_TO_ADJUST_MESSAGE));
  });

  it('un ajuste que deja la fila en negativo lanza', () => {
    expect(() => allocateVatAdjustment([{ taxes: [row(0.5)] }], -1)).toThrow(
      new BadRequestException(ADJUSTMENT_MAKES_NEGATIVE_MESSAGE),
    );
  });
});

describe('resolveVatCreditStatus', () => {
  const base: VatCreditInput = {
    vatTotal: 15,
    storeTaxEnabled: true,
    storeRegime: FiscalRegime.GENERAL,
    supplierRegime: FiscalRegime.GENERAL,
    supplierTaxId: 'J0310000000001',
    documentNumber: 'FAC-1',
  };

  it('todas las condiciones → CREDITABLE', () => {
    expect(resolveVatCreditStatus(base)).toBe(VatCreditStatus.CREDITABLE);
  });

  it.each<[string, Partial<VatCreditInput>, VatCreditStatus]>([
    ['sin IVA', { vatTotal: 0 }, VatCreditStatus.NO_VAT],
    [
      'tienda sin tax_enabled',
      { storeTaxEnabled: false },
      VatCreditStatus.STORE_NOT_CREDITING,
    ],
    [
      'tienda cuota fija',
      { storeRegime: FiscalRegime.CUOTA_FIJA },
      VatCreditStatus.STORE_NOT_CREDITING,
    ],
    [
      'proveedor cuota fija',
      { supplierRegime: FiscalRegime.CUOTA_FIJA },
      VatCreditStatus.SUPPLIER_CUOTA_FIJA,
    ],
    [
      'RUC vacío',
      { supplierTaxId: null },
      VatCreditStatus.NO_VALID_SUPPLIER_RUC,
    ],
    [
      'RUC legado inválido',
      { supplierTaxId: '123' },
      VatCreditStatus.NO_VALID_SUPPLIER_RUC,
    ],
    [
      'sin número de documento',
      { documentNumber: '  ' },
      VatCreditStatus.MISSING_DOCUMENT_NUMBER,
    ],
  ])('%s', (_name, override, expected) => {
    expect(resolveVatCreditStatus({ ...base, ...override })).toBe(expected);
  });

  it('el RUC se normaliza antes de validar (guiones y minúsculas)', () => {
    expect(
      resolveVatCreditStatus({ ...base, supplierTaxId: 'j031-000000000-1' }),
    ).toBe(VatCreditStatus.CREDITABLE);
  });

  it('precedencia: tienda sin IVA y proveedor cuota fija → STORE_NOT_CREDITING', () => {
    expect(
      resolveVatCreditStatus({
        ...base,
        storeTaxEnabled: false,
        supplierRegime: FiscalRegime.CUOTA_FIJA,
        supplierTaxId: null,
        documentNumber: null,
      }),
    ).toBe(VatCreditStatus.STORE_NOT_CREDITING);
  });

  it('precedencia: proveedor cuota fija gana a RUC y número faltantes', () => {
    expect(
      resolveVatCreditStatus({
        ...base,
        supplierRegime: FiscalRegime.CUOTA_FIJA,
        supplierTaxId: null,
        documentNumber: null,
      }),
    ).toBe(VatCreditStatus.SUPPLIER_CUOTA_FIJA);
  });

  it('proveedor con régimen nulo no es cuota fija', () => {
    expect(resolveVatCreditStatus({ ...base, supplierRegime: null })).toBe(
      VatCreditStatus.CREDITABLE,
    );
  });
});

describe('resolveReturnVatCreditStatus', () => {
  const base = {
    vatTotal: 15,
    storeTaxEnabled: true,
    storeRegime: FiscalRegime.GENERAL,
    supplierRegime: null,
    originalStatus: null,
  };

  it('hereda el estado de la compra original', () => {
    expect(
      resolveReturnVatCreditStatus({
        ...base,
        originalStatus: VatCreditStatus.SUPPLIER_CUOTA_FIJA,
      }),
    ).toBe(VatCreditStatus.SUPPLIER_CUOTA_FIJA);
  });

  it('sin IVA es NO_VAT aunque la original fuera acreditable', () => {
    expect(
      resolveReturnVatCreditStatus({
        ...base,
        vatTotal: 0,
        originalStatus: VatCreditStatus.CREDITABLE,
      }),
    ).toBe(VatCreditStatus.NO_VAT);
  });

  it('sin compra de origen aplica solo reglas de tienda y proveedor', () => {
    expect(resolveReturnVatCreditStatus(base)).toBe(VatCreditStatus.CREDITABLE);
    expect(
      resolveReturnVatCreditStatus({ ...base, storeTaxEnabled: false }),
    ).toBe(VatCreditStatus.STORE_NOT_CREDITING);
    expect(
      resolveReturnVatCreditStatus({
        ...base,
        supplierRegime: FiscalRegime.CUOTA_FIJA,
      }),
    ).toBe(VatCreditStatus.SUPPLIER_CUOTA_FIJA);
  });
});
