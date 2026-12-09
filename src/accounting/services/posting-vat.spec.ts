import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';

import { VatCreditStatus } from '../../utils/enums';
import { AccountingSetupService } from './accounting-setup.service';
import { PENDING_SOURCES, paramsFor } from './pending-sources';
import { PostingService } from './posting.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));

const ACCOUNTS = {
  INVENTORY: 1104,
  VAT_RECEIVABLE: 1105,
  COST_OF_GOODS: 5101,
  ACCOUNTS_PAYABLE: 2101,
  OPERATING_EXPENSES: 5201,
  EXPENSES_PAYABLE: 2102,
};

interface WrittenLine {
  accountId: number;
  debit: number;
  credit: number;
}
interface WrittenEntry {
  sourceType: string;
  journalCode: string;
  lines: WrittenLine[];
}
interface PostingInternals {
  postPurchases: (m: EntityManager, ctx: unknown) => Promise<unknown>;
  postExpenses: (m: EntityManager, ctx: unknown) => Promise<unknown>;
  postPurchaseReturns: (m: EntityManager, ctx: unknown) => Promise<unknown>;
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

const sum = (lines: WrittenLine[], key: 'debit' | 'credit') =>
  Math.round(lines.reduce((total, l) => total + l[key], 0) * 100);

describe('PostingService · IVA acreditable y devoluciones de compra', () => {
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
      return Promise.resolve({ id: 1 });
    });
  });

  const lineFor = (entry: WrittenEntry, accountId: number) =>
    entry.lines.find((l) => l.accountId === accountId);

  const purchaseRow = (status: VatCreditStatus) => ({
    id: '1',
    purchase_number: 'FC-1',
    supplier_id: '3',
    entry_date: '2026-12-08',
    subtotal: '100',
    tax_total: '15',
    total: '115',
    supplier_invoice_number: 'F-1',
    vat_credit_status: status,
  });

  describe('compras', () => {
    it('CREDITABLE → IVA a VAT_RECEIVABLE, asiento cuadrado', async () => {
      query.mockResolvedValueOnce([purchaseRow(VatCreditStatus.CREDITABLE)]);
      await internals.postPurchases(manager, CTX);
      const [entry] = written;
      expect(lineFor(entry, ACCOUNTS.VAT_RECEIVABLE)?.debit).toBe(15);
      expect(lineFor(entry, ACCOUNTS.COST_OF_GOODS)).toBeUndefined();
      expect(sum(entry.lines, 'debit')).toBe(sum(entry.lines, 'credit'));
    });

    it.each([
      VatCreditStatus.SUPPLIER_CUOTA_FIJA,
      VatCreditStatus.STORE_NOT_CREDITING,
      VatCreditStatus.NO_VALID_SUPPLIER_RUC,
      VatCreditStatus.MISSING_DOCUMENT_NUMBER,
    ])(
      '%s → IVA a 5101 Costo de ventas, sin VAT_RECEIVABLE y cuadrado',
      async (status) => {
        query.mockResolvedValueOnce([purchaseRow(status)]);
        await internals.postPurchases(manager, CTX);
        const [entry] = written;
        expect(lineFor(entry, ACCOUNTS.COST_OF_GOODS)?.debit).toBe(15);
        expect(lineFor(entry, ACCOUNTS.VAT_RECEIVABLE)).toBeUndefined();
        expect(lineFor(entry, ACCOUNTS.INVENTORY)?.debit).toBe(100);
        expect(lineFor(entry, ACCOUNTS.ACCOUNTS_PAYABLE)?.credit).toBe(115);
        expect(sum(entry.lines, 'debit')).toBe(sum(entry.lines, 'credit'));
      },
    );

    it('regresión: la consulta excluye documentos ya contabilizados', async () => {
      query.mockResolvedValueOnce([]);
      await internals.postPurchases(manager, CTX);
      expect((query.mock.calls as string[][])[0][0]).toContain('NOT EXISTS');
      expect(written).toHaveLength(0);
    });
  });

  describe('gastos', () => {
    const expenseRow = (status: VatCreditStatus) => ({
      id: '2',
      expense_number: 'GAS-1',
      supplier_id: null,
      employee_id: null,
      entry_date: '2026-12-08',
      subtotal: '100',
      tax_total: '15',
      total: '115',
      vendor_reference: 'R-1',
      description: null,
      vat_credit_status: status,
    });
    // La consulta de detalle recibe si el IVA es acreditable en $3; el mock
    // devuelve lo que haría la base para cada caso.
    const mockDetail = (isCreditable: boolean) =>
      query.mockImplementation((sql: string, params: unknown[]) => {
        if (sql.includes('FROM expense_items')) {
          expect(params[2]).toBe(isCreditable);
          return Promise.resolve([
            {
              account_id: String(ACCOUNTS.OPERATING_EXPENSES),
              monto: isCreditable ? '100' : '115',
              label: 'Luz',
            },
          ]);
        }
        return Promise.resolve([
          expenseRow(
            isCreditable ? VatCreditStatus.CREDITABLE : VatCreditStatus.NO_VAT,
          ),
        ]);
      });

    it('CREDITABLE → una sola línea de IVA acreditable y cuadrado', async () => {
      mockDetail(true);
      await internals.postExpenses(manager, CTX);
      const [entry] = written;
      expect(
        entry.lines.filter((l) => l.accountId === ACCOUNTS.VAT_RECEIVABLE),
      ).toHaveLength(1);
      expect(lineFor(entry, ACCOUNTS.OPERATING_EXPENSES)?.debit).toBe(100);
      expect(sum(entry.lines, 'debit')).toBe(sum(entry.lines, 'credit'));
    });

    it('no acreditable → el IVA se suma a la cuenta de la línea, sin VAT_RECEIVABLE', async () => {
      query.mockImplementation((sql: string, params: unknown[]) => {
        if (sql.includes('FROM expense_items')) {
          expect(params[2]).toBe(false);
          return Promise.resolve([
            {
              account_id: String(ACCOUNTS.OPERATING_EXPENSES),
              monto: '115',
              label: 'Luz',
            },
          ]);
        }
        return Promise.resolve([
          expenseRow(VatCreditStatus.SUPPLIER_CUOTA_FIJA),
        ]);
      });
      await internals.postExpenses(manager, CTX);
      const [entry] = written;
      expect(lineFor(entry, ACCOUNTS.OPERATING_EXPENSES)?.debit).toBe(115);
      expect(lineFor(entry, ACCOUNTS.VAT_RECEIVABLE)).toBeUndefined();
      expect(sum(entry.lines, 'debit')).toBe(sum(entry.lines, 'credit'));
    });
  });

  describe('PURCHASE_RETURN', () => {
    const returnRow = (status: VatCreditStatus) => ({
      id: '8',
      return_number: 'DC-1',
      supplier_id: '3',
      entry_date: '2026-12-08',
      subtotal: '20',
      tax_total: '3',
      total: '23',
      vat_credit_status: status,
    });

    it('CREDITABLE: D cuentas por pagar total · C inventario subtotal · C IVA acreditable', async () => {
      query.mockResolvedValueOnce([returnRow(VatCreditStatus.CREDITABLE)]);
      await internals.postPurchaseReturns(manager, CTX);
      const [entry] = written;
      expect(entry.sourceType).toBe('PURCHASE_RETURN');
      expect(entry.journalCode).toBe('COM');
      expect(lineFor(entry, ACCOUNTS.ACCOUNTS_PAYABLE)?.debit).toBe(23);
      expect(lineFor(entry, ACCOUNTS.INVENTORY)?.credit).toBe(20);
      expect(lineFor(entry, ACCOUNTS.VAT_RECEIVABLE)?.credit).toBe(3);
      expect(sum(entry.lines, 'debit')).toBe(sum(entry.lines, 'credit'));
    });

    it('no acreditable: el IVA vuelve por 5101, no por VAT_RECEIVABLE', async () => {
      query.mockResolvedValueOnce([
        returnRow(VatCreditStatus.SUPPLIER_CUOTA_FIJA),
      ]);
      await internals.postPurchaseReturns(manager, CTX);
      const [entry] = written;
      expect(lineFor(entry, ACCOUNTS.COST_OF_GOODS)?.credit).toBe(3);
      expect(lineFor(entry, ACCOUNTS.VAT_RECEIVABLE)).toBeUndefined();
      expect(sum(entry.lines, 'debit')).toBe(sum(entry.lines, 'credit'));
    });

    it('la consulta salta devoluciones con vat_credit_status NULL y las ya asentadas', async () => {
      query.mockResolvedValueOnce([]);
      await internals.postPurchaseReturns(manager, CTX);
      const sql = (query.mock.calls as string[][])[0][0];
      expect(sql).toContain('r.vat_credit_status IS NOT NULL');
      expect(sql).toContain("e.source_type = 'PURCHASE_RETURN'");
      expect(written).toHaveLength(0);
    });
  });

  describe('PENDING_SOURCES', () => {
    it('PURCHASE_RETURN aparece, usa zona horaria y solo cuenta las que tienen estado de crédito', () => {
      const source = PENDING_SOURCES.find((s) => s.type === 'PURCHASE_RETURN');
      expect(source).toBeDefined();
      expect(source?.needsTimezone).toBe(true);
      expect(source?.sql).toContain('r.vat_credit_status IS NOT NULL');
      expect(paramsFor(source!, 1, 'a', 'b', 'tz')).toHaveLength(4);
    });
  });
});
