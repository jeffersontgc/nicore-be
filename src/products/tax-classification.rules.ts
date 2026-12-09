import { BadRequestException } from '@nestjs/common';

import { TaxClassification } from '../utils/enums';

export const GRAVADO_NEEDS_RATE_MESSAGE =
  'Un impuesto gravado necesita una tasa mayor que cero.';
export const NON_GRAVADO_NEEDS_ZERO_RATE_MESSAGE =
  'Un impuesto exento, exonerado o de exportación va con tasa 0.';

/**
 * Coherencia entre tipo y tasa del impuesto, sobre el estado **resultante**:
 * `GRAVADO` exige tasa > 0; el resto exige tasa 0.
 */
export const assertClassificationMatchesRate = (
  classification: TaxClassification,
  rate: number,
): void => {
  const isZeroRate = Math.round(rate * 10000) === 0;
  if (classification === TaxClassification.GRAVADO) {
    if (isZeroRate) throw new BadRequestException(GRAVADO_NEEDS_RATE_MESSAGE);
    return;
  }
  if (!isZeroRate) {
    throw new BadRequestException(NON_GRAVADO_NEEDS_ZERO_RATE_MESSAGE);
  }
};
