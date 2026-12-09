import { BadRequestException } from '@nestjs/common';

import { TaxClassification } from '../utils/enums';
import {
  assertClassificationMatchesRate,
  GRAVADO_NEEDS_RATE_MESSAGE,
  NON_GRAVADO_NEEDS_ZERO_RATE_MESSAGE,
} from './tax-classification.rules';

describe('assertClassificationMatchesRate', () => {
  it('GRAVADO con tasa > 0 pasa', () => {
    expect(() =>
      assertClassificationMatchesRate(TaxClassification.GRAVADO, 0.15),
    ).not.toThrow();
  });

  it('GRAVADO con tasa 0 → 400', () => {
    expect(() =>
      assertClassificationMatchesRate(TaxClassification.GRAVADO, 0),
    ).toThrow(new BadRequestException(GRAVADO_NEEDS_RATE_MESSAGE));
  });

  it.each([
    TaxClassification.EXENTO,
    TaxClassification.EXONERADO,
    TaxClassification.EXPORTACION,
  ])('%s con tasa 0 pasa y con 0,15 → 400', (classification) => {
    expect(() =>
      assertClassificationMatchesRate(classification, 0),
    ).not.toThrow();
    expect(() => assertClassificationMatchesRate(classification, 0.15)).toThrow(
      new BadRequestException(NON_GRAVADO_NEEDS_ZERO_RATE_MESSAGE),
    );
  });

  it('una tasa menor a la precisión de 4 decimales cuenta como 0', () => {
    expect(() =>
      assertClassificationMatchesRate(TaxClassification.EXENTO, 0.00001),
    ).not.toThrow();
  });
});
