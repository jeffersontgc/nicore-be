import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { VatCreditStatus } from '../../utils/enums';
import { AccountingSetupService } from './accounting-setup.service';
import { CHART, MAPPINGS } from './chart-of-accounts';
import { PENDING_SOURCES, paramsFor } from './pending-sources';
import { PostingService } from './posting.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));

const ACCOUNTS = {
  INVENTORY: 1104,
  VAT_RECEIVABLE: 1105,
  COST_OF_GOODS: 5101,
  ACCOUNTS_PAYABLE: 2101,
  EXPENSES_PAYABLE: 2102,
  IR_WITHHOLDING_PAYABLE: 2104,
  CASH: 1101,
  BANK: 1102,
};

interface WrittenLine {
  accountId: number;
  debit: number;
  credit: number;
  supplierId?: number | null;
}
interface WrittenEntry {
  sourceType: string;
  sourceId: string;
  journalCode: string;
  date: string;
  reference: string | null;
  lines: WrittenLine[];
}
interface PostingInternals {
  postPurchases: (m: EntityManager, ctx: unknown) => Promise<unknown>;
  postPurchasePayments: (m: EntityManager, ctx: unknown) => Promise<unknown>;
  postIrWithholdings: (
    m: EntityManager,
    ctx: unknown,
    isVoid: boolean,
  ) => Promise<{ posted: number; skipped: number; amount: number }>;
  accountsFor: jest.Mock;
  write: jest.Mock;
}

const CTX = {
  storeId: 1,
  timezone: 'America/Managua',
  from: '2026-12-01',
  to: '2026-12-31',
  userId: 9,
};

const retention = (overrides: Record<string, string | null> = {}) => ({
  id: '90',
  withholding_number: 'RET-000001',
  amount: '200.00',
  code: '22',
  party_name: 'Distribuidora S.A.',
  supplier_id: '3',
  source_type: 'PURCHASE',
  entry_date: '2026-12-08',
  ...overrides,
});

describe('PostingService · retenciones IR', () => {
  let internals: PostingInternals;
  let query: jest.Mock;
  let manager: EntityManager;
  let written: WrittenEntry[];

  beforeEach(async () => {
    written = [];
    query = jest.fn();
    manager = { query } as unknown as EntityManager;
    const module = await Test.createTestingModule({
      providers: [
        PostingService,
        { provide: getDataSourceToken(), useValue: {} },
        { provide: AccountingSetupService, useValue: {} },
      ],
    }).compile();
    internals = module.get<PostingInternals>(PostingService);
    internals.accountsFor = jest.fn().mockResolvedValue(ACCOUNTS);
    internals.write = jest.fn((_m: unknown, entry: WrittenEntry) => {
      written.push(entry);
      return Promise.resolve(1);
    });
  });

  const lineFor = (entry: WrittenEntry, accountId: number) =>
    entry.lines.find((line) => line.accountId === accountId);

  describe('IR_WITHHOLDING', () => {
    it('compra: Dr 2101 con el proveedor / Cr 2104, en el diario COM y con el número RET-', async () => {
      query.mockResolvedValueOnce([retention()]);
      const result = await internals.postIrWithholdings(manager, CTX, false);

      const [entry] = written;
      expect(entry.sourceType).toBe('IR_WITHHOLDING');
      expect(entry.sourceId).toBe('90');
      expect(entry.journalCode).toBe('COM');
      expect(entry.date).toBe('2026-12-08');
      expect(entry.reference).toBe('RET-000001');
      expect(lineFor(entry, ACCOUNTS.ACCOUNTS_PAYABLE)).toEqual(
        expect.objectContaining({ debit: 200, credit: 0, supplierId: 3 }),
      );
      expect(lineFor(entry, ACCOUNTS.IR_WITHHOLDING_PAYABLE)).toEqual(
        expect.objectContaining({ debit: 0, credit: 200 }),
      );
      expect(result).toEqual({ posted: 1, skipped: 0, amount: 200 });
    });

    it('gasto: usa 2102 Gastos por pagar y el diario GAS', async () => {
      query.mockResolvedValueOnce([retention({ source_type: 'EXPENSE' })]);
      await internals.postIrWithholdings(manager, CTX, false);

      const [entry] = written;
      expect(entry.journalCode).toBe('GAS');
      expect(lineFor(entry, ACCOUNTS.EXPENSES_PAYABLE)?.debit).toBe(200);
      expect(lineFor(entry, ACCOUNTS.ACCOUNTS_PAYABLE)).toBeUndefined();
    });

    it('barre todas sin importar el estado: una anulada conserva su asiento original', async () => {
      query.mockResolvedValueOnce([]);
      await internals.postIrWithholdings(manager, CTX, false);
      const sql = (query.mock.calls as string[][])[0][0];
      expect(sql).toContain('w.withheld_on BETWEEN');
      expect(sql).not.toContain("w.status = 'VOIDED'");
      expect(sql).not.toContain("w.status = 'ACTIVE'");
      expect(sql).toContain("e.source_type = 'IR_WITHHOLDING'");
    });

    it('el asiento queda cuadrado y sin importe en negativo', async () => {
      query.mockResolvedValueOnce([retention({ amount: '1234.57' })]);
      await internals.postIrWithholdings(manager, CTX, false);
      const [entry] = written;
      const debits = entry.lines.reduce((sum, line) => sum + line.debit, 0);
      const credits = entry.lines.reduce((sum, line) => sum + line.credit, 0);
      expect(debits).toBe(credits);
    });
  });

  describe('IR_WITHHOLDING_VOID', () => {
    it('es el asiento inverso: Dr 2104 / Cr 2101, fechado el día de la anulación', async () => {
      query.mockResolvedValueOnce([retention({ entry_date: '2027-01-10' })]);
      await internals.postIrWithholdings(manager, CTX, true);

      const [entry] = written;
      expect(entry.sourceType).toBe('IR_WITHHOLDING_VOID');
      expect(entry.date).toBe('2027-01-10');
      expect(lineFor(entry, ACCOUNTS.IR_WITHHOLDING_PAYABLE)).toEqual(
        expect.objectContaining({ debit: 200, credit: 0 }),
      );
      expect(lineFor(entry, ACCOUNTS.ACCOUNTS_PAYABLE)).toEqual(
        expect.objectContaining({ debit: 0, credit: 200, supplierId: 3 }),
      );
    });

    it('solo barre las anuladas con voided_on en el rango y no repite las ya asentadas', async () => {
      query.mockResolvedValueOnce([]);
      await internals.postIrWithholdings(manager, CTX, true);
      const sql = (query.mock.calls as string[][])[0][0];
      expect(sql).toContain("w.status = 'VOIDED'");
      expect(sql).toContain('w.voided_on BETWEEN');
      expect(sql).toContain("e.source_type = 'IR_WITHHOLDING_VOID'");
      expect(sql).toContain('NOT EXISTS');
    });

    it('anulada en el mes siguiente: el original cae en el mes 1 y el VOID en el mes 2', async () => {
      // Mes 1: se barre la retención por su withheld_on.
      query.mockResolvedValueOnce([retention({ entry_date: '2026-12-08' })]);
      await internals.postIrWithholdings(manager, CTX, false);
      // Mes 2: la misma retención ya anulada se barre por su voided_on.
      query.mockResolvedValueOnce([retention({ entry_date: '2027-01-10' })]);
      await internals.postIrWithholdings(
        manager,
        { ...CTX, from: '2027-01-01', to: '2027-01-31' },
        true,
      );

      expect(written.map((entry) => [entry.sourceType, entry.date])).toEqual([
        ['IR_WITHHOLDING', '2026-12-08'],
        ['IR_WITHHOLDING_VOID', '2027-01-10'],
      ]);
      // Neto de los dos asientos sobre 2104: cero.
      const net = written.reduce(
        (sum, entry) =>
          sum +
          (lineFor(entry, ACCOUNTS.IR_WITHHOLDING_PAYABLE)!.credit -
            lineFor(entry, ACCOUNTS.IR_WITHHOLDING_PAYABLE)!.debit),
        0,
      );
      expect(net).toBe(0);
    });
  });

  describe('compra con retención: el saldo del proveedor cierra en 0', () => {
    it('PURCHASE + IR_WITHHOLDING + pago neto → 2101 en 0 y 2104 en 200', async () => {
      // Compra: base 10,000 + IVA 1,500, acreditable.
      query.mockResolvedValueOnce([
        {
          id: '40',
          purchase_number: 'FC-1',
          supplier_id: '3',
          entry_date: '2026-12-08',
          subtotal: '10000',
          tax_total: '1500',
          total: '11500',
          supplier_invoice_number: 'F-1',
          vat_credit_status: VatCreditStatus.CREDITABLE,
        },
      ]);
      await internals.postPurchases(manager, CTX);

      // Retención del 2 % sobre la base sin IVA.
      query.mockResolvedValueOnce([retention({ amount: '200.00' })]);
      await internals.postIrWithholdings(manager, CTX, false);

      // Pago por transferencia de lo que queda: 11,500 − 200.
      query.mockResolvedValueOnce([
        {
          id: '70',
          amount: '11300',
          reference: null,
          entry_date: '2026-12-09',
          purchase_number: 'FC-1',
          supplier_id: '3',
          method: 'BANK',
        },
      ]);
      await internals.postPurchasePayments(manager, CTX);

      const [purchase, withholding, payment] = written;
      expect(lineFor(purchase, ACCOUNTS.INVENTORY)?.debit).toBe(10000);
      expect(lineFor(purchase, ACCOUNTS.VAT_RECEIVABLE)?.debit).toBe(1500);
      expect(lineFor(purchase, ACCOUNTS.ACCOUNTS_PAYABLE)?.credit).toBe(11500);
      expect(lineFor(withholding, ACCOUNTS.ACCOUNTS_PAYABLE)?.debit).toBe(200);
      expect(lineFor(payment, ACCOUNTS.ACCOUNTS_PAYABLE)?.debit).toBe(11300);

      const balanceOf = (accountId: number): number =>
        Math.round(
          written
            .flatMap((entry) => entry.lines)
            .filter((line) => line.accountId === accountId)
            .reduce((sum, line) => sum + line.credit - line.debit, 0) * 100,
        ) / 100;
      expect(balanceOf(ACCOUNTS.ACCOUNTS_PAYABLE)).toBe(0);
      expect(balanceOf(ACCOUNTS.IR_WITHHOLDING_PAYABLE)).toBe(200);
    });
  });

  describe('enlaces y pendientes', () => {
    it('el plan de cuentas siembra 1106 y los dos enlaces nuevos', () => {
      const advance = CHART.find((account) => account.code === '1106');
      expect(advance).toEqual(
        expect.objectContaining({
          name: 'Anticipos y retenciones de IR',
          parent: '11',
          isControl: false,
        }),
      );
      expect(MAPPINGS).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: 'IR_WITHHOLDING_PAYABLE',
            account: '2104',
          }),
          expect.objectContaining({ code: 'IR_ADVANCE', account: '1106' }),
        ]),
      );
    });

    it.each(['IR_WITHHOLDING', 'IR_WITHHOLDING_VOID'])(
      'PENDING_SOURCES %s no usa zona horaria (las columnas son date)',
      (type) => {
        const source = PENDING_SOURCES.find((item) => item.type === type);
        expect(source).toBeDefined();
        expect(source!.needsTimezone).toBe(false);
        expect(paramsFor(source!, 1, 'a', 'b', 'tz')).toHaveLength(3);
      },
    );

    it('PENDING_SOURCES cuenta lo mismo que barre el motor (mismo filtro de estado y fecha)', async () => {
      const pending = (type: string) =>
        PENDING_SOURCES.find((item) => item.type === type)!.sql;
      expect(pending('IR_WITHHOLDING')).toContain('w.withheld_on BETWEEN');
      expect(pending('IR_WITHHOLDING')).not.toContain('w.status =');
      expect(pending('IR_WITHHOLDING_VOID')).toContain("w.status = 'VOIDED'");
      expect(pending('IR_WITHHOLDING_VOID')).toContain('w.voided_on BETWEEN');

      query.mockResolvedValueOnce([]);
      await internals.postIrWithholdings(manager, CTX, true);
      const swept = (query.mock.calls as string[][])[0][0];
      expect(swept).toContain("w.status = 'VOIDED'");
      expect(swept).toContain('w.voided_on BETWEEN');
    });
  });
});

describe('PostingService.post · falta el enlace de retenciones', () => {
  it('sin IR_WITHHOLDING_PAYABLE los orígenes de retención fallan con «Faltan enlaces…» y los demás siguen', async () => {
    const mappingRows = MAPPINGS.filter(
      (mapping) => mapping.code !== 'IR_WITHHOLDING_PAYABLE',
    ).map((mapping) => ({ mapping_code: mapping.code, account_id: '1' }));
    const query = jest.fn((sql: string) =>
      Promise.resolve(
        sql.includes('accounting_account_mappings') ? mappingRows : [],
      ),
    );
    const manager = { query };

    const module = await Test.createTestingModule({
      providers: [
        PostingService,
        {
          provide: getDataSourceToken(),
          useValue: {
            transaction: (cb: (m: unknown) => unknown) => cb(manager),
          },
        },
        {
          provide: AccountingSetupService,
          useValue: {
            storeInfo: jest
              .fn()
              .mockResolvedValue({ id: 1, timezone: 'America/Managua' }),
            isActive: jest.fn().mockResolvedValue(true),
          },
        },
      ],
    }).compile();

    const results = await module
      .get(PostingService)
      .post(
        new TenantScope(1, 1, [1], 1),
        'store',
        '2026-12-01',
        '2026-12-31',
        9,
      );

    const failed = results.filter((result) =>
      result.label.includes('no se pudo'),
    );
    expect(failed.map((result) => result.sourceType)).toEqual([
      'IR_WITHHOLDING',
      'IR_WITHHOLDING_VOID',
    ]);
    expect(failed[0].label).toContain(
      'Faltan enlaces contables: IR_WITHHOLDING_PAYABLE',
    );
    const ok = results.filter((result) => !result.label.includes('no se pudo'));
    expect(ok.map((result) => result.sourceType)).toEqual(
      expect.arrayContaining(['SALE', 'PURCHASE', 'EXPENSE']),
    );
  });
});
