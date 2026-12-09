import { BadRequestException } from '@nestjs/common';

import { TaxpayerPersonType } from './enums';
import {
  inferPersonTypeFromRuc,
  isValidRuc,
  normalizeRuc,
  resolveTaxIdChange,
  resolveTaxIdForCreate,
  RUC_FORMAT_MESSAGE,
} from './ruc';

const LEGAL_RUC = 'J0310000000000';
const NATURAL_RUC = '0010101800001A';

describe('normalizeRuc', () => {
  it('pasa a mayúsculas y quita guiones y espacios', () => {
    expect(normalizeRuc(' j031-000000 000 0 ')).toBe('J0310000000000');
  });
});

describe('isValidRuc', () => {
  it('acepta jurídica (letra + 13 dígitos) y natural (13 dígitos + letra)', () => {
    expect(isValidRuc(LEGAL_RUC)).toBe(true);
    expect(isValidRuc(NATURAL_RUC)).toBe(true);
  });

  it.each([
    ['13 caracteres', 'J031000000000'],
    ['15 caracteres', 'J03100000000000'],
    ['letra en medio', '00101018A00001'],
    ['dos letras', 'JJ310000000000'],
    ['vacío', ''],
    ['minúscula sin normalizar', 'j0310000000000'],
  ])('rechaza %s', (_label, value) => {
    expect(isValidRuc(value)).toBe(false);
  });
});

describe('inferPersonTypeFromRuc', () => {
  it('letra inicial es jurídica, final es natural, otro caso es null', () => {
    expect(inferPersonTypeFromRuc(LEGAL_RUC)).toBe(TaxpayerPersonType.JURIDICA);
    expect(inferPersonTypeFromRuc(NATURAL_RUC)).toBe(
      TaxpayerPersonType.NATURAL,
    );
    expect(inferPersonTypeFromRuc('123')).toBeNull();
    expect(inferPersonTypeFromRuc(null)).toBeNull();
  });
});

describe('resolveTaxIdChange', () => {
  it('si no vino, no cambia', () => {
    expect(resolveTaxIdChange(undefined, LEGAL_RUC)).toEqual({
      changed: false,
    });
  });

  it('vacío borra el guardado (null)', () => {
    expect(resolveTaxIdChange('  ', LEGAL_RUC)).toEqual({
      changed: true,
      value: null,
    });
  });

  it('vacío sin nada guardado no cambia', () => {
    expect(resolveTaxIdChange('', null)).toEqual({ changed: false });
  });

  it('regresión: un valor legado inválido igual al guardado no cambia ni falla', () => {
    expect(resolveTaxIdChange('123', '123')).toEqual({ changed: false });
  });

  it('igual al guardado tras normalizar no cambia', () => {
    expect(resolveTaxIdChange('j031-0000000000', 'J0310000000000')).toEqual({
      changed: false,
    });
  });

  it('distinto e inválido lanza BadRequestException con el mensaje', () => {
    expect(() => resolveTaxIdChange('456', '123')).toThrow(
      new BadRequestException(RUC_FORMAT_MESSAGE),
    );
  });

  it('distinto y válido devuelve el valor normalizado', () => {
    expect(resolveTaxIdChange('j031-000000-0000', null)).toEqual({
      changed: true,
      value: 'J0310000000000',
    });
  });
});

describe('resolveTaxIdForCreate', () => {
  it('vacío o ausente es undefined; válido se normaliza; inválido falla', () => {
    expect(resolveTaxIdForCreate(undefined)).toBeUndefined();
    expect(resolveTaxIdForCreate('')).toBeUndefined();
    expect(resolveTaxIdForCreate('j0310000000000')).toBe(LEGAL_RUC);
    expect(() => resolveTaxIdForCreate('abc')).toThrow(BadRequestException);
  });
});
