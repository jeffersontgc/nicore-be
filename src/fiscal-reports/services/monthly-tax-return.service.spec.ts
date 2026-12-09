import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { StoreFiscalProfileService } from '../../stores/services/store-fiscal-profile.service';
import {
  FiscalRegime,
  FiscalReturnAvailability,
  PmdExemptReason,
  TaxClassification,
  TaxpayerSize,
} from '../../utils/enums';
import { MonthlyTaxReturnService } from './monthly-tax-return.service';
import { VatCreditAnnexService } from './vat-credit-annex.service';
import { VatDebitService } from './vat-debit.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));

const SCOPE = new TenantScope(1, 1, [5], 5);

const debit = (
  netBase: number,
  debitVat: number,
): Awaited<ReturnType<VatDebitService['find']>> => ({
  lines: [
    TaxClassification.GRAVADO,
    TaxClassification.EXENTO,
    TaxClassification.EXONERADO,
    TaxClassification.EXPORTACION,
  ].map((classification, index) => ({
    classification,
    salesBase: 0,
    returnsBase: 0,
    netBase: index === 0 ? netBase : 0,
    salesVat: 0,
    returnsVat: 0,
    netVat: index === 0 ? debitVat : 0,
  })),
  saleCount: 3,
  saleReturnCount: 1,
  debitVat,
});

const annexRow = (isRucValid: boolean, hasDocumentNumber: boolean) => ({
  isRucValid,
  hasDocumentNumber,
});

const annex = (
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
  rows: [],
  totalVat: 0,
  returnedVat: 0,
  nonCreditableVat: 0,
  ...overrides,
});

describe('MonthlyTaxReturnService', () => {
  let service: MonthlyTaxReturnService;
  let findProfile: jest.Mock;
  let findDebit: jest.Mock;
  let findAnnex: jest.Mock;

  const profile = (overrides: Record<string, unknown> = {}) => ({
    storeId: 5,
    fiscalRegime: FiscalRegime.GENERAL,
    personType: 'JURIDICA',
    isTaxIdValid: true,
    taxpayerSize: TaxpayerSize.RESTO,
    operationsStartedOn: null,
    taxEnabled: true,
    ...overrides,
  });

  beforeEach(async () => {
    findProfile = jest.fn().mockResolvedValue(profile());
    findDebit = jest.fn().mockResolvedValue(debit(0, 0));
    findAnnex = jest.fn().mockResolvedValue(annex());
    const module = await Test.createTestingModule({
      providers: [
        MonthlyTaxReturnService,
        {
          provide: StoreFiscalProfileService,
          useValue: { findByStoreId: findProfile },
        },
        { provide: VatDebitService, useValue: { find: findDebit } },
        { provide: VatCreditAnnexService, useValue: { find: findAnnex } },
      ],
    }).compile();
    service = module.get(MonthlyTaxReturnService);
  });

  it('sin régimen: MISSING_FISCAL_REGIME, sin cifras y sin consultar débito ni crédito', async () => {
    findProfile.mockResolvedValue(profile({ fiscalRegime: null }));
    const result = await service.find(SCOPE, 2026, 11);
    expect(result.availability).toBe(
      FiscalReturnAvailability.MISSING_FISCAL_REGIME,
    );
    expect(result.vat).toBeNull();
    expect(result.pmd).toBeNull();
    expect(findDebit).not.toHaveBeenCalled();
    expect(findAnnex).not.toHaveBeenCalled();
  });

  it('cuota fija: NOT_GENERAL_REGIME, sin cifras', async () => {
    findProfile.mockResolvedValue(
      profile({ fiscalRegime: FiscalRegime.CUOTA_FIJA }),
    );
    const result = await service.find(SCOPE, 2026, 11);
    expect(result.availability).toBe(
      FiscalReturnAvailability.NOT_GENERAL_REGIME,
    );
    expect(result.vat).toBeNull();
    expect(findDebit).not.toHaveBeenCalled();
  });

  it('devuelve el período del mes', async () => {
    const result = await service.find(SCOPE, 2028, 2);
    expect(result.periodStart).toBe('2028-02-01');
    expect(result.periodEnd).toBe('2028-02-29');
    expect(findDebit).toHaveBeenCalledWith(5, '2028-02-01', '2028-03-01');
  });

  it('saldo a pagar: débito 150, crédito 100', async () => {
    findDebit.mockResolvedValue(debit(1000, 150));
    findAnnex.mockResolvedValue(annex({ totalVat: 100 }));
    const { vat } = await service.find(SCOPE, 2026, 11);
    expect(vat).toMatchObject({
      balance: 50,
      vatPayable: 50,
      vatInFavor: 0,
    });
  });

  it('saldo a favor: débito 50, crédito 100', async () => {
    findDebit.mockResolvedValue(debit(1000, 50));
    findAnnex.mockResolvedValue(annex({ totalVat: 100 }));
    const { vat } = await service.find(SCOPE, 2026, 11);
    expect(vat).toMatchObject({
      balance: -50,
      vatPayable: 0,
      vatInFavor: 50,
    });
  });

  it('las devoluciones de compra restan crédito', async () => {
    findDebit.mockResolvedValue(debit(1000, 50));
    findAnnex.mockResolvedValue(
      annex({ totalVat: 100, returnedVat: 30, nonCreditableVat: 8 }),
    );
    const { vat } = await service.find(SCOPE, 2026, 11);
    expect(vat).toMatchObject({
      creditVat: 100,
      purchaseReturnsVat: 30,
      netCreditVat: 70,
      nonCreditableVat: 8,
      vatInFavor: 20,
    });
  });

  it('cuenta una sola vez las filas con RUC inválido o sin número', async () => {
    findAnnex.mockResolvedValue(
      annex({
        rows: [
          annexRow(true, true),
          annexRow(false, true),
          annexRow(true, false),
          annexRow(false, false),
        ],
      }),
    );
    const { vat } = await service.find(SCOPE, 2026, 11);
    expect(vat?.creditRowsWithIssues).toBe(3);
  });

  it('PMD RESTO: 1 % de los ingresos brutos', async () => {
    findDebit.mockResolvedValue(debit(10000, 1500));
    const { pmd } = await service.find(SCOPE, 2026, 11);
    expect(pmd).toMatchObject({
      grossIncome: 10000,
      categoryRate: 0.01,
      appliedRate: 0.01,
      amount: 100,
      isExempt: false,
      exemptReason: null,
    });
  });

  it('PMD GRANDE: 3 %', async () => {
    findProfile.mockResolvedValue(
      profile({ taxpayerSize: TaxpayerSize.GRANDE }),
    );
    findDebit.mockResolvedValue(debit(10000, 0));
    const { pmd } = await service.find(SCOPE, 2026, 11);
    expect(pmd?.amount).toBe(300);
  });

  it('PMD exento: tasa 0, monto 0, con motivo y fecha límite', async () => {
    findProfile.mockResolvedValue(
      profile({ operationsStartedOn: '2025-06-01' }),
    );
    findDebit.mockResolvedValue(debit(10000, 0));
    const { pmd } = await service.find(SCOPE, 2027, 3);
    expect(pmd).toMatchObject({
      isExempt: true,
      appliedRate: 0,
      amount: 0,
      categoryRate: 0.01,
      exemptUntil: '2027-12-31',
      exemptReason: PmdExemptReason.NEW_BUSINESS,
      operationsStartedOn: '2025-06-01',
    });
  });

  it('PMD no exento al llegar el cuarto año', async () => {
    findProfile.mockResolvedValue(
      profile({ operationsStartedOn: '2025-06-01' }),
    );
    findDebit.mockResolvedValue(debit(10000, 0));
    const { pmd } = await service.find(SCOPE, 2028, 1);
    expect(pmd?.isExempt).toBe(false);
    expect(pmd?.amount).toBe(100);
  });

  it('sin fecha de inicio: no exento y sin fecha límite', async () => {
    const { pmd } = await service.find(SCOPE, 2026, 11);
    expect(pmd).toMatchObject({
      isExempt: false,
      exemptUntil: null,
      operationsStartedOn: null,
    });
  });

  it('base negativa: el monto es 0', async () => {
    findDebit.mockResolvedValue(debit(-500, -75));
    const { pmd } = await service.find(SCOPE, 2026, 11);
    expect(pmd).toMatchObject({ grossIncome: -500, amount: 0 });
  });

  it('GENERAL con IVA apagado igual devuelve cifras', async () => {
    findProfile.mockResolvedValue(profile({ taxEnabled: false }));
    const result = await service.find(SCOPE, 2026, 11);
    expect(result.isTaxEnabled).toBe(false);
    expect(result.vat).not.toBeNull();
  });

  it('sin tienda concreta lanza BadRequestException', async () => {
    await expect(
      service.find(new TenantScope(1, 1, [5, 6]), 2026, 11),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
