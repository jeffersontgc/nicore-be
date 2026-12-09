import {
  FiscalRegime,
  TaxpayerPersonType,
  TaxpayerSize,
} from '../../utils/enums';
import {
  effectivePmdRate,
  FISCAL_INCOHERENCE_MESSAGES,
  findFiscalIncoherence,
  FiscalState,
  isPmdExempt,
  pmdExemptUntil,
  todayInTimeZone,
} from './fiscal-profile.rules';

const profile = (
  overrides: Partial<{
    fiscalRegime: FiscalRegime | null;
    taxpayerSize: TaxpayerSize;
    operationsStartedOn: string | null;
  }> = {},
) => ({
  fiscalRegime: FiscalRegime.GENERAL as FiscalRegime | null,
  taxpayerSize: TaxpayerSize.RESTO,
  operationsStartedOn: null as string | null,
  ...overrides,
});

describe('isPmdExempt', () => {
  it('exento en el año de inicio y los dos siguientes, no en el tercero', () => {
    expect(isPmdExempt('2024-06-15', '2024-12-31')).toBe(true);
    expect(isPmdExempt('2024-06-15', '2025-01-01')).toBe(true);
    expect(isPmdExempt('2024-06-15', '2026-12-31')).toBe(true);
    expect(isPmdExempt('2024-06-15', '2027-01-01')).toBe(false);
  });

  it('sin fecha de inicio no hay exención', () => {
    expect(isPmdExempt(null, '2026-01-01')).toBe(false);
  });
});

describe('effectivePmdRate', () => {
  it.each([
    [TaxpayerSize.GRANDE, 0.03],
    [TaxpayerSize.PRINCIPAL, 0.02],
    [TaxpayerSize.RESTO, 0.01],
  ])('tasa de %s es %s', (taxpayerSize, rate) => {
    expect(effectivePmdRate(profile({ taxpayerSize }), '2026-05-01')).toBe(
      rate,
    );
  });

  it('cuota fija y sin declarar devuelven null', () => {
    expect(
      effectivePmdRate(
        profile({ fiscalRegime: FiscalRegime.CUOTA_FIJA }),
        '2026-05-01',
      ),
    ).toBeNull();
    expect(
      effectivePmdRate(profile({ fiscalRegime: null }), '2026-05-01'),
    ).toBeNull();
  });

  it('exento devuelve 0', () => {
    expect(
      effectivePmdRate(
        profile({ operationsStartedOn: '2026-01-10' }),
        '2026-05-01',
      ),
    ).toBe(0);
  });
});

describe('findFiscalIncoherence', () => {
  const coherentCashFixed: FiscalState = {
    fiscalRegime: FiscalRegime.CUOTA_FIJA,
    personType: TaxpayerPersonType.NATURAL,
    taxpayerSize: TaxpayerSize.RESTO,
    isWithholdingAgent: false,
    taxEnabled: false,
  };

  it('cuota fija coherente no tiene error', () => {
    expect(findFiscalIncoherence(coherentCashFixed)).toBeNull();
  });

  it('R1: cuota fija con jurídica o sin declarar', () => {
    expect(
      findFiscalIncoherence({
        ...coherentCashFixed,
        personType: TaxpayerPersonType.JURIDICA,
      }),
    ).toBe(FISCAL_INCOHERENCE_MESSAGES.R1);
    expect(
      findFiscalIncoherence({ ...coherentCashFixed, personType: null }),
    ).toBe(FISCAL_INCOHERENCE_MESSAGES.R1);
  });

  it('R2: cuota fija con agente retenedor', () => {
    expect(
      findFiscalIncoherence({ ...coherentCashFixed, isWithholdingAgent: true }),
    ).toBe(FISCAL_INCOHERENCE_MESSAGES.R2);
  });

  it('R3: cuota fija con IVA encendido', () => {
    expect(
      findFiscalIncoherence({ ...coherentCashFixed, taxEnabled: true }),
    ).toBe(FISCAL_INCOHERENCE_MESSAGES.R3);
  });

  it('R4: cuota fija con categoría distinta de RESTO', () => {
    expect(
      findFiscalIncoherence({
        ...coherentCashFixed,
        taxpayerSize: TaxpayerSize.PRINCIPAL,
      }),
    ).toBe(FISCAL_INCOHERENCE_MESSAGES.R4);
  });

  it('general con IVA apagado es coherente', () => {
    expect(
      findFiscalIncoherence({
        fiscalRegime: FiscalRegime.GENERAL,
        personType: TaxpayerPersonType.JURIDICA,
        taxpayerSize: TaxpayerSize.GRANDE,
        isWithholdingAgent: true,
        taxEnabled: false,
      }),
    ).toBeNull();
  });
});

describe('todayInTimeZone', () => {
  it('usa la zona de la tienda, no UTC', () => {
    const instant = new Date('2026-03-01T03:00:00Z');
    expect(todayInTimeZone('America/Managua', instant)).toBe('2026-02-28');
    expect(todayInTimeZone('UTC', instant)).toBe('2026-03-01');
  });
});

describe('pmdExemptUntil', () => {
  it('devuelve null sin fecha de inicio', () => {
    expect(pmdExemptUntil(null)).toBeNull();
  });

  it('devuelve el 31 de diciembre del tercer año contando el de inicio', () => {
    expect(pmdExemptUntil('2025-06-01')).toBe('2027-12-31');
  });

  it('es coherente con isPmdExempt en el borde', () => {
    const until = pmdExemptUntil('2025-06-01') as string;
    expect(isPmdExempt('2025-06-01', until)).toBe(true);
    expect(isPmdExempt('2025-06-01', '2028-01-01')).toBe(false);
  });
});
