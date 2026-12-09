import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { VatCreditSourceType } from '../../utils/enums';
import { VatCreditAnnexArgs } from '../dto/vat-credit-annex.args';
import { VatCreditAnnexService } from './vat-credit-annex.service';

const SCOPE = new TenantScope(1, 1, [5], 5);

const sourceRow = (overrides: Record<string, unknown> = {}) => ({
  uuid: 'u1',
  source_number: 'FC-000001',
  tax_id: 'J0310000000001',
  name: 'Distribuidora S.A.',
  document_number: 'F-1',
  description: null,
  issue_date: '2026-12-05',
  taxable_base: '100.00',
  vat_amount: '15.00',
  ...overrides,
});

describe('VatCreditAnnexService', () => {
  let service: VatCreditAnnexService;
  let query: jest.Mock;
  let purchases: unknown[];
  let expenses: unknown[];

  beforeEach(async () => {
    purchases = [];
    expenses = [];
    query = jest.fn((sql: string) => {
      if (sql.includes('FROM purchases p\n        LEFT JOIN LATERAL'))
        return Promise.resolve(purchases);
      if (sql.includes('FROM expenses x\n        LEFT JOIN LATERAL'))
        return Promise.resolve(expenses);
      if (sql.includes('FROM purchase_returns'))
        return Promise.resolve([{ vat: '2.50' }]);
      return Promise.resolve([{ vat: '7.25' }]);
    });
    const module = await Test.createTestingModule({
      providers: [
        VatCreditAnnexService,
        { provide: getDataSourceToken(), useValue: { query } },
      ],
    }).compile();
    service = module.get(VatCreditAnnexService);
  });

  const sqlOf = (fragment: string): string =>
    (query.mock.calls as string[][])
      .map((c) => c[0])
      .find((sql) => sql.includes(fragment))!;

  it('filtra solo CREDITABLE, sin borradores/anuladas/gastos borrados, por mes y tienda', async () => {
    await service.find(SCOPE, 2026, 12);
    const purchasesSql = sqlOf('FROM purchases p\n        LEFT JOIN LATERAL');
    expect(purchasesSql).toContain("p.vat_credit_status = 'CREDITABLE'");
    expect(purchasesSql).toContain("p.status NOT IN ('DRAFT', 'CANCELLED')");
    expect(purchasesSql).toContain('p.store_id = $1');
    expect(purchasesSql).toContain('pi.tax_amount > 0');

    const expensesSql = sqlOf('FROM expenses x\n        LEFT JOIN LATERAL');
    expect(expensesSql).toContain("x.vat_credit_status = 'CREDITABLE'");
    expect(expensesSql).toContain('x.deleted_at IS NULL');
    expect(expensesSql).toContain("x.status NOT IN ('DRAFT', 'CANCELLED')");
    expect(expensesSql).toContain('x.store_id = $1');

    const calls = query.mock.calls as Array<[string, unknown[]]>;
    for (const [, params] of calls) {
      expect(params).toEqual([5, '2026-12-01', '2027-01-01']);
    }
  });

  it('el mes se toma de purchase_date/expense_date, y la fecha E es la del papel con respaldo en la de registro', async () => {
    await service.find(SCOPE, 2026, 3);
    expect(sqlOf('FROM purchases p\n        LEFT JOIN LATERAL')).toContain(
      'coalesce(p.supplier_invoice_date, p.purchase_date)',
    );
    expect(sqlOf('FROM purchases p\n        LEFT JOIN LATERAL')).toContain(
      'p.purchase_date >= $2::date AND p.purchase_date < $3::date',
    );
    expect((query.mock.calls as unknown[][])[0][1]).toEqual([
      5,
      '2026-03-01',
      '2026-04-01',
    ]);
  });

  it('arma las filas A-H, ordena por fecha y número, y suma F, G y los avisos', async () => {
    purchases = [sourceRow({ uuid: 'p1', issue_date: '2026-12-10' })];
    expenses = [
      sourceRow({
        uuid: 'x1',
        source_number: 'GAS-000001',
        issue_date: '2026-12-02',
        description: null,
        taxable_base: '50.00',
        vat_amount: '7.50',
        tax_id: '123',
        document_number: ' ',
      }),
    ];
    const annex = await service.find(SCOPE, 2026, 12);

    expect(annex.rows.map((r) => r.sourceUuid)).toEqual(['x1', 'p1']);
    expect(annex.rows[1]).toEqual({
      sourceType: VatCreditSourceType.PURCHASE,
      sourceUuid: 'p1',
      sourceNumber: 'FC-000001',
      supplierTaxId: 'J0310000000001',
      supplierName: 'Distribuidora S.A.',
      documentNumber: 'F-1',
      description: 'Compra de mercadería',
      issueDate: '2026-12-10',
      taxableBase: 100,
      vatAmount: 15,
      rowCode: null,
      isRucValid: true,
      hasDocumentNumber: true,
    });
    expect(annex.rows[0]).toEqual(
      expect.objectContaining({
        sourceType: VatCreditSourceType.EXPENSE,
        description: 'Gasto',
        isRucValid: false,
        hasDocumentNumber: false,
        rowCode: null,
      }),
    );
    expect(annex.totalTaxableBase).toBe(150);
    expect(annex.totalVat).toBe(22.5);
    expect(annex.nonCreditableVat).toBe(7.25);
    expect(annex.returnedVat).toBe(2.5);
  });

  it('un mes sin movimiento devuelve filas vacías', async () => {
    const annex = await service.find(SCOPE, 2026, 12);
    expect(annex.rows).toEqual([]);
    expect(annex.totalVat).toBe(0);
  });

  it('sin tienda concreta lanza 400', async () => {
    await expect(
      service.find(new TenantScope(1, 1, [5, 6]), 2026, 1),
    ).rejects.toThrow(BadRequestException);
  });

  it('el DTO rechaza mes 13 y años fuera de rango', async () => {
    const bad = (month: number, year = 2026) =>
      validate(
        plainToInstance(VatCreditAnnexArgs, {
          storeUuid: '00000000-0000-4000-8000-000000000001',
          year,
          month,
        }),
      );
    expect((await bad(13)).map((e) => e.property)).toContain('month');
    expect((await bad(0)).map((e) => e.property)).toContain('month');
    expect((await bad(1, 1999)).map((e) => e.property)).toContain('year');
    expect(await bad(12)).toHaveLength(0);
  });
});
