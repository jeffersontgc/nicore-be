import { BadRequestException } from '@nestjs/common';

import {
  FiscalRegime,
  IrWithholdingDisabledReason,
  IrWithholdingSuggestion,
} from '../../utils/enums';
import {
  calculateWithholdingAmount,
  proposeIrWithholding,
  ProposeWithholdingInput,
  resolveStoreWithholdingAvailability,
  roundHalfUp2,
} from './ir-withholding.rules';

const RUC = 'J0310000000001';

const proposal = (overrides: Partial<ProposeWithholdingInput> = {}) =>
  proposeIrWithholding({
    supplierRegime: FiscalRegime.GENERAL,
    isSupplierExempt: false,
    supplierDefaultCode: null,
    partyTaxId: RUC,
    documentSubtotal: 5000,
    ...overrides,
  });

describe('resolveStoreWithholdingAvailability', () => {
  const eligible = {
    isWithholdingAgent: true,
    fiscalRegime: FiscalRegime.GENERAL,
    isTaxIdValid: true,
  };

  it('agente retenedor, régimen general y RUC válido: habilitada', () => {
    expect(resolveStoreWithholdingAvailability(eligible)).toEqual({
      isEnabled: true,
      disabledReason: null,
    });
  });

  it('sin marcar agente retenedor', () => {
    expect(
      resolveStoreWithholdingAvailability({
        ...eligible,
        isWithholdingAgent: false,
      }).disabledReason,
    ).toBe(IrWithholdingDisabledReason.NOT_WITHHOLDING_AGENT);
  });

  it('la cuota fija no retiene', () => {
    expect(
      resolveStoreWithholdingAvailability({
        ...eligible,
        fiscalRegime: FiscalRegime.CUOTA_FIJA,
      }).disabledReason,
    ).toBe(IrWithholdingDisabledReason.NOT_GENERAL_REGIME);
  });

  it('régimen sin declarar tampoco retiene', () => {
    expect(
      resolveStoreWithholdingAvailability({ ...eligible, fiscalRegime: null })
        .disabledReason,
    ).toBe(IrWithholdingDisabledReason.NOT_GENERAL_REGIME);
  });

  it('RUC propio inválido', () => {
    expect(
      resolveStoreWithholdingAvailability({ ...eligible, isTaxIdValid: false })
        .disabledReason,
    ).toBe(IrWithholdingDisabledReason.INVALID_STORE_RUC);
  });
});

describe('proposeIrWithholding', () => {
  describe('mínimo del 2 % (códigos 22, 23 y 24)', () => {
    it('base 999.99 queda bajo el mínimo y no retiene', () => {
      const result = proposal({ documentSubtotal: 999.99 });
      expect(result.suggestion).toBe(IrWithholdingSuggestion.BELOW_MINIMUM);
      expect(result.amount).toBe(0);
    });

    it('base 1000 ya retiene: 20.00', () => {
      const result = proposal({ documentSubtotal: 1000 });
      expect(result.suggestion).toBe(IrWithholdingSuggestion.APPLY);
      expect(result.amount).toBe(20);
    });

    it('base 1000.01 retiene 20.00', () => {
      expect(proposal({ documentSubtotal: 1000.01 }).amount).toBe(20);
    });

    it.each(['23', '24'])('el código %s comparte el mínimo', (code) => {
      expect(proposal({ documentSubtotal: 999.99, code }).suggestion).toBe(
        IrWithholdingSuggestion.BELOW_MINIMUM,
      );
    });
  });

  describe('códigos sin mínimo', () => {
    it.each([
      ['25', 3],
      ['26', 5],
      ['27', 10],
    ])('el código %s con base 100 retiene %s', (code, expected) => {
      const result = proposal({ documentSubtotal: 100, code });
      expect(result.suggestion).toBe(IrWithholdingSuggestion.APPLY);
      expect(result.amount).toBe(expected);
    });
  });

  describe('base', () => {
    it('sin base pedida usa el subtotal del documento (sin IVA)', () => {
      const result = proposal({ documentSubtotal: 10000 });
      expect(result.baseAmount).toBe(10000);
      expect(result.amount).toBe(200);
    });

    it('una base menor se respeta', () => {
      const result = proposal({ documentSubtotal: 10000, baseAmount: 4000 });
      expect(result.baseAmount).toBe(4000);
      expect(result.amount).toBe(80);
    });

    it('una base mayor que el subtotal se rechaza', () => {
      expect(() =>
        proposal({ documentSubtotal: 1000, baseAmount: 1000.01 }),
      ).toThrow(BadRequestException);
    });

    it('una base en cero o negativa se rechaza', () => {
      expect(() => proposal({ baseAmount: 0 })).toThrow(BadRequestException);
      expect(() => proposal({ baseAmount: -5 })).toThrow(BadRequestException);
    });
  });

  describe('código', () => {
    it('sin nada propone el 22', () => {
      expect(proposal().entry.code).toBe('22');
    });

    it('el código del proveedor gana al 22', () => {
      expect(proposal({ supplierDefaultCode: '27' }).entry.code).toBe('27');
    });

    it('el código pedido gana al del proveedor y al 22', () => {
      expect(
        proposal({ supplierDefaultCode: '27', code: '25' }).entry.code,
      ).toBe('25');
    });

    it.each(['21', '99'])(
      'el código %s no es de los que retiene la tienda',
      (code) => {
        expect(() => proposal({ code })).toThrow(
          `El código ${code} no es de retenciones que hace la tienda.`,
        );
      },
    );
  });

  describe('régimen y condición del proveedor', () => {
    it('régimen sin declarar se trata como general: se propone', () => {
      expect(proposal({ supplierRegime: null }).suggestion).toBe(
        IrWithholdingSuggestion.APPLY,
      );
    });

    it('cuota fija: no se propone y sin monto', () => {
      const result = proposal({ supplierRegime: FiscalRegime.CUOTA_FIJA });
      expect(result.suggestion).toBe(
        IrWithholdingSuggestion.SUPPLIER_CUOTA_FIJA,
      );
      // El monto que se retendría si se fuerza (la UI ya no lo calcula).
      expect(result.amount).toBeGreaterThan(0);
      expect(result.isBelowMinimum).toBe(false);
    });

    it('exento o cuota fija bajo el mínimo: monto 0 e isBelowMinimum', () => {
      for (const override of [
        { isSupplierExempt: true },
        { supplierRegime: FiscalRegime.CUOTA_FIJA },
      ]) {
        const result = proposal({ ...override, documentSubtotal: 999.99 });
        expect(result.isBelowMinimum).toBe(true);
        expect(result.amount).toBe(0);
      }
    });

    it('exento sobre el mínimo: monto calculado para forzar', () => {
      const result = proposal({
        isSupplierExempt: true,
        documentSubtotal: 1000,
      });
      expect(result.suggestion).toBe(IrWithholdingSuggestion.SUPPLIER_EXEMPT);
      expect(result.amount).toBe(20);
    });

    it('exento: no se propone', () => {
      expect(proposal({ isSupplierExempt: true }).suggestion).toBe(
        IrWithholdingSuggestion.SUPPLIER_EXEMPT,
      );
    });
  });

  describe('precedencia de la sugerencia', () => {
    const everythingWrong = {
      partyTaxId: null,
      isSupplierExempt: true,
      supplierRegime: FiscalRegime.CUOTA_FIJA,
      documentSubtotal: 500,
    };

    it('MISSING_PARTY_ID gana a todo', () => {
      expect(proposal(everythingWrong).suggestion).toBe(
        IrWithholdingSuggestion.MISSING_PARTY_ID,
      );
    });

    it('un RUC en blanco cuenta como faltante', () => {
      expect(proposal({ partyTaxId: '   ' }).suggestion).toBe(
        IrWithholdingSuggestion.MISSING_PARTY_ID,
      );
    });

    it('SUPPLIER_EXEMPT gana a cuota fija y a mínimo', () => {
      expect(proposal({ ...everythingWrong, partyTaxId: RUC }).suggestion).toBe(
        IrWithholdingSuggestion.SUPPLIER_EXEMPT,
      );
    });

    it('SUPPLIER_CUOTA_FIJA gana a BELOW_MINIMUM', () => {
      expect(
        proposal({
          ...everythingWrong,
          partyTaxId: RUC,
          isSupplierExempt: false,
        }).suggestion,
      ).toBe(IrWithholdingSuggestion.SUPPLIER_CUOTA_FIJA);
    });
  });
});

describe('redondeo', () => {
  it('half-up a 2 decimales', () => {
    expect(calculateWithholdingAmount(1000.25, 0.02)).toBe(20.01);
    expect(calculateWithholdingAmount(1234.565, 0.02)).toBe(24.69);
    expect(calculateWithholdingAmount(1000.75, 0.02)).toBe(20.02);
  });

  it('roundHalfUp2 no se cae por la coma flotante (1.005, 20.005)', () => {
    expect(roundHalfUp2(1.005)).toBe(1.01);
    expect(roundHalfUp2(20.005)).toBe(20.01);
  });
});
