import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { CashSessionsService } from '../../cash-registers/services/cash-sessions.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { IrWithholdingsService } from '../../ir-withholdings/services/ir-withholdings.service';
import { loadCatalogTaxes } from '../../stores/fiscal/purchase-vat.queries';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import { FiscalRegime, IrWithholdingSourceType } from '../../utils/enums';
import { ExpensesWriteService } from './expenses-write.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('../../stores/fiscal/purchase-vat.queries', () => ({
  loadCatalogTaxes: jest.fn(),
}));

const SCOPE = new TenantScope(1, 1, [5], 5);
const CATEGORY_UUID = '00000000-0000-4000-8000-000000000005';

type Call = { sql: string; params: unknown[] };

describe('ExpensesWriteService · retención IR', () => {
  let service: ExpensesWriteService;
  let calls: Call[];
  let expenseRow: Record<string, unknown>;
  let applyToExpense: jest.Mock;
  let voidActiveForDocument: jest.Mock;

  const sqlCalls = (fragment: string): Call[] =>
    calls.filter((call) => call.sql.includes(fragment));

  const withholdingOf = (amount: number) => ({
    id: 90,
    uuid: 'ret-uuid',
    number: 'RET-000001',
    amount,
  });

  beforeEach(async () => {
    calls = [];
    expenseRow = {
      id: '50',
      uuid: 'exp-uuid',
      store_branch_id: null,
      expense_number: 'GAS-000001',
      status: 'APPROVED',
      total: '5750',
      paid_total: '0',
      outstanding_amount: '5750',
    };
    applyToExpense = jest.fn().mockResolvedValue(withholdingOf(100));
    voidActiveForDocument = jest.fn().mockResolvedValue(null);

    const query = jest.fn((sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      if (sql.includes('FROM expense_categories WHERE uuid'))
        return Promise.resolve([{ id: '1' }]);
      if (sql.includes('AS code FROM stores'))
        return Promise.resolve([{ code: 'NIO' }]);
      if (sql.includes('FROM stores s'))
        return Promise.resolve([
          { tax_enabled: true, fiscal_regime: FiscalRegime.GENERAL },
        ]);
      if (sql.includes('SELECT id FROM store_branches'))
        return Promise.resolve([{ id: '7' }]);
      if (sql.includes('INSERT INTO expenses'))
        return Promise.resolve([{ id: '50', uuid: 'exp-uuid' }]);
      if (sql.includes('INSERT INTO expense_items'))
        return Promise.resolve([{ id: '60' }]);
      if (sql.includes('INSERT INTO expense_payments'))
        return Promise.resolve([{ id: '70' }]);
      if (sql.includes('FROM expenses\n        WHERE uuid'))
        return Promise.resolve([expenseRow]);
      if (sql.includes('SELECT outstanding_amount'))
        return Promise.resolve([{ outstanding: '0' }]);
      return Promise.resolve([]);
    });
    const manager = { query };

    const module = await Test.createTestingModule({
      providers: [
        ExpensesWriteService,
        {
          provide: getDataSourceToken(),
          useValue: {
            transaction: (cb: (m: unknown) => unknown) => cb(manager),
          },
        },
        {
          provide: DocumentSequencesService,
          useValue: { next: jest.fn().mockResolvedValue('GAS-000001') },
        },
        {
          provide: CashSessionsService,
          useValue: {
            currentSession: jest.fn().mockResolvedValue({ id: 1 }),
          },
        },
        {
          provide: IrWithholdingsService,
          useValue: {
            applyToExpense,
            voidActiveForDocument,
            todayInStore: jest.fn().mockResolvedValue('2026-12-20'),
          },
        },
      ],
    }).compile();
    service = module.get(ExpensesWriteService);
    (loadCatalogTaxes as jest.Mock).mockResolvedValue(new Map());
  });

  const create = (overrides: Record<string, unknown> = {}) =>
    service.create(SCOPE, 9, {
      storeUuid: 's',
      expenseDate: '2026-12-08',
      vendorReference: 'REC-1',
      // 5,000 sin IVA: la base de la retención.
      lines: [{ categoryUuid: CATEGORY_UUID, unitAmount: 5000, quantity: 1 }],
      ...overrides,
    });

  const pay = (amount: number, irWithholding?: Record<string, unknown>) =>
    service.pay(SCOPE, 9, {
      storeUuid: 's',
      uuid: 'exp-uuid',
      amount,
      ...(irWithholding && { irWithholding }),
    });

  describe('al registrar', () => {
    it('la retención exige un pago: sin paidNow responde 400 y no escribe nada', async () => {
      await expect(create({ irWithholding: {} })).rejects.toThrow(
        'La retención se aplica al pagar el gasto.',
      );
      expect(applyToExpense).not.toHaveBeenCalled();
      expect(sqlCalls('INSERT INTO expenses')).toHaveLength(0);
    });

    it('con pago, retiene antes de escribir el pago y con la fecha del gasto', async () => {
      const result = await create({ paidNow: 4900, irWithholding: {} });

      expect(applyToExpense).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          documentId: 50,
          storeId: 5,
          withheldOn: '2026-12-08',
        }),
      );
      const orderOfCall = (fragment: string) =>
        calls.findIndex((call) => call.sql.includes(fragment));
      expect(orderOfCall('SET status = $2::expense_status')).toBeLessThan(
        orderOfCall('INSERT INTO expense_payments'),
      );
      expect(sqlCalls('INSERT INTO expense_payments')[0].params).toContain(
        4900,
      );
      expect(result.message).toContain('Retención RET-000001 por C$100.00.');
    });

    it('no se puede pagar más que el total menos lo retenido', async () => {
      await expect(
        create({ paidNow: 5000, irWithholding: {} }),
      ).rejects.toThrow(
        'Del gasto GAS-000001 quedan 4900.00 por pagar y se intentó pagar 5000.00.',
      );
      expect(sqlCalls('INSERT INTO expense_payments')).toHaveLength(0);
    });

    it('sin irWithholding no se llama al servicio de retenciones', async () => {
      await create({ paidNow: 5000 });
      expect(applyToExpense).not.toHaveBeenCalled();
    });
  });

  describe('al pagar', () => {
    it('lo pendiente sale neto: no deja pagar más que pendiente − retención', async () => {
      await expect(pay(5650.01, {})).rejects.toThrow(
        'Del gasto GAS-000001 quedan 5650.00 por pagar y se intentó pagar 5650.01.',
      );
      expect(sqlCalls('INSERT INTO expense_payments')).toHaveLength(0);
    });

    it('con la retención aplicada se puede pagar justo el neto', async () => {
      const result = await pay(5650, {});

      expect(applyToExpense).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ documentId: 50, withheldOn: '2026-12-20' }),
      );
      expect(sqlCalls('INSERT INTO expense_payments')[0].params).toContain(
        5650,
      );
      expect(result.message).toContain('Retención RET-000001 por C$100.00.');
    });

    it('el recálculo resta lo retenido y marca PAID con pagado + retenido ≥ total', async () => {
      await pay(5650, {});
      const refresh = sqlCalls('SET paid_total')[0].sql;
      expect(refresh).toContain(
        'e.total - coalesce(pagado.total, 0) - e.withheld_amount',
      );
      expect(refresh).toContain(
        'coalesce(pagado.total, 0) + e.withheld_amount >= e.total',
      );
    });

    it('regresión: pendiente == retención → monto 0 solo retiene, sin pago ni caja', async () => {
      expenseRow = { ...expenseRow, outstanding_amount: '100' };
      const result = await pay(0, {});
      expect(sqlCalls('INSERT INTO expense_payments')).toHaveLength(0);
      expect(sqlCalls('SET paid_total')).toHaveLength(1);
      expect(result.message).toContain('Retención RET-000001');
    });

    it('regresión: retención mayor que lo pendiente → 400 y no escribe pago', async () => {
      expenseRow = { ...expenseRow, outstanding_amount: '50' };
      await expect(pay(0, {})).rejects.toThrow(
        'es mayor que lo pendiente del gasto',
      );
      expect(sqlCalls('INSERT INTO expense_payments')).toHaveLength(0);
    });

    it('monto 0 sin retención → 400', async () => {
      await expect(pay(0)).rejects.toThrow('al menos 0.01');
    });

    it('el gasto se lee con FOR UPDATE al pagar', async () => {
      await pay(5650, {});
      expect(sqlCalls('FOR UPDATE').length).toBeGreaterThan(0);
    });

    it('un segundo pago que pide retención responde 409 y no paga', async () => {
      applyToExpense.mockRejectedValue(
        new ConflictException('GAS-000001 ya tiene la retención RET-000001.'),
      );
      await expect(pay(100, {})).rejects.toThrow(ConflictException);
      expect(sqlCalls('INSERT INTO expense_payments')).toHaveLength(0);
    });

    it('un abono sin irWithholding no duplica la retención', async () => {
      expenseRow = { ...expenseRow, outstanding_amount: '5650' };
      await pay(1000);
      expect(applyToExpense).not.toHaveBeenCalled();
    });

    it('un gasto en borrador no se paga ni se retiene', async () => {
      expenseRow = { ...expenseRow, status: 'DRAFT' };
      await expect(pay(100, {})).rejects.toThrow(BadRequestException);
      expect(applyToExpense).not.toHaveBeenCalled();
    });
  });

  describe('al cancelar', () => {
    it('un gasto con solo retención (paidTotal 0) se cancela y su retención se anula', async () => {
      expenseRow = {
        ...expenseRow,
        paid_total: '0',
        outstanding_amount: '5650',
      };
      await service.cancel(SCOPE, 9, 'exp-uuid', 'Error de captura');
      expect(voidActiveForDocument).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          reason: 'Gasto cancelado: Error de captura',
        }),
      );
      expect(sqlCalls('FOR UPDATE').length).toBeGreaterThan(0);
    });

    it('anula defensivamente cualquier retención activa', async () => {
      await service.cancel(SCOPE, 9, 'exp-uuid', 'Error de captura');
      expect(voidActiveForDocument).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          sourceType: IrWithholdingSourceType.EXPENSE,
          documentId: 50,
          userId: 9,
        }),
      );
    });
  });
});
