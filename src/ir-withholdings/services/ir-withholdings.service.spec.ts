import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import { StoreFiscalProfileService } from '../../stores/services/store-fiscal-profile.service';
import { SupplierAccountService } from '../../suppliers/services/supplier-account.service';
import { FiscalRegime, IrWithholdingSourceType } from '../../utils/enums';
import { IrWithholdingsService } from './ir-withholdings.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000001' }));

const SCOPE = new TenantScope(1, 1, [5], 5);
const RUC = 'J0310000000001';

type Row = Record<string, string | boolean | null>;

const purchaseRow = (overrides: Row = {}): Row => ({
  id: '40',
  uuid: 'purchase-uuid',
  store_id: '5',
  branch_id: '7',
  number: 'FC-000001',
  supplier_document_number: 'FAC-1',
  status: 'CREDIT',
  subtotal: '10000.00',
  total: '11500.00',
  paid_total: '0.00',
  withheld_amount: '0.00',
  supplier_id: '3',
  supplier_regime: FiscalRegime.GENERAL,
  is_supplier_exempt: false,
  supplier_default_code: null,
  party_name: 'Distribuidora S.A.',
  party_tax_id: RUC,
  ...overrides,
});

const expenseRow = (overrides: Row = {}): Row =>
  purchaseRow({
    id: '60',
    uuid: 'expense-uuid',
    number: 'GAS-000001',
    status: 'APPROVED',
    subtotal: '5000.00',
    total: '5750.00',
    branch_id: null,
    supplier_id: null,
    ...overrides,
  });

const activeRow = (overrides: Row = {}): Row => ({
  id: '90',
  uuid: 'ret-uuid',
  store_id: '5',
  branch_id: '7',
  number: 'RET-000001',
  source_type: 'PURCHASE',
  purchase_id: '40',
  expense_id: null,
  supplier_id: '3',
  party_name: 'Distribuidora S.A.',
  party_tax_id: RUC,
  code: '22',
  concept: 'Compra de bienes y servicios en general',
  rate: '0.0200',
  minimum_base: '1000.00',
  catalog_version: 'DMI-2019-03',
  document_subtotal: '10000.00',
  base_amount: '10000.00',
  amount: '200.00',
  withheld_on: '2026-12-08',
  status: 'ACTIVE',
  ...overrides,
});

describe('IrWithholdingsService', () => {
  let service: IrWithholdingsService;
  let calls: Array<{ sql: string; params: unknown[] }>;
  let documentRow: Row;
  let existing: Row | null;
  let lockedRow: Row | null;
  let returnedSum: string;
  let insertError: Error | null;
  let profile: {
    isWithholdingAgent: boolean;
    fiscalRegime: FiscalRegime | null;
    isTaxIdValid: boolean;
  };
  let unwithhold: jest.Mock;
  let withhold: jest.Mock;
  let manager: { query: jest.Mock };

  const insertCall = () =>
    calls.find((call) => call.sql.includes('INSERT INTO ir_withholdings'));
  const sqlCalls = (fragment: string) =>
    calls.filter((call) => call.sql.includes(fragment));

  beforeEach(async () => {
    calls = [];
    documentRow = purchaseRow();
    existing = null;
    lockedRow = null;
    returnedSum = '0';
    insertError = null;
    profile = {
      isWithholdingAgent: true,
      fiscalRegime: FiscalRegime.GENERAL,
      isTaxIdValid: true,
    };
    unwithhold = jest.fn().mockResolvedValue(undefined);
    withhold = jest.fn().mockResolvedValue(undefined);

    manager = {
      query: jest.fn((sql: string, params: unknown[] = []) => {
        calls.push({ sql, params });
        if (sql.includes('SELECT d.id::text')) {
          return Promise.resolve(documentRow ? [documentRow] : []);
        }
        if (sql.includes('FOR UPDATE') || sql.includes('w.uuid = $1')) {
          return Promise.resolve(lockedRow ? [lockedRow] : []);
        }
        if (sql.includes('FROM ir_withholdings w')) {
          return Promise.resolve(existing ? [existing] : []);
        }
        if (sql.includes('FROM store_branches')) {
          return Promise.resolve([{ id: '1' }]);
        }
        if (sql.includes('INSERT INTO ir_withholdings')) {
          if (insertError) return Promise.reject(insertError);
          return Promise.resolve([{ id: '91' }]);
        }
        if (sql.includes('FROM purchase_returns')) {
          return Promise.resolve([{ returned: returnedSum }]);
        }
        if (
          sql.includes('FROM branch_settings') ||
          sql.includes('AT TIME ZONE')
        ) {
          return Promise.resolve([{ today: '2026-12-20' }]);
        }
        if (sql.includes('SELECT outstanding_amount')) {
          return Promise.resolve([{ outstanding: '0' }]);
        }
        return Promise.resolve([]);
      }),
    };

    const module = await Test.createTestingModule({
      providers: [
        IrWithholdingsService,
        {
          provide: getDataSourceToken(),
          useValue: {
            transaction: (cb: (m: unknown) => unknown) => cb(manager),
          },
        },
        {
          provide: DocumentSequencesService,
          useValue: { next: jest.fn().mockResolvedValue('RET-000001') },
        },
        {
          provide: StoreFiscalProfileService,
          useValue: { findByStoreId: jest.fn(() => Promise.resolve(profile)) },
        },
        {
          provide: SupplierAccountService,
          useValue: {
            lockAccount: jest.fn().mockResolvedValue({ id: 1 }),
            unwithhold,
            withhold,
          },
        },
      ],
    }).compile();
    service = module.get(IrWithholdingsService);
  });

  const applyToPurchase = (
    input: { code?: string; baseAmount?: number; reason?: string } = {},
  ) =>
    service.applyToPurchase(manager as never, {
      documentId: 40,
      storeId: 5,
      input,
      userId: 9,
      withheldOn: '2026-12-08',
    });

  describe('aplicar a una compra', () => {
    it('retiene el 2 % de la base sin IVA y guarda el snapshot del catálogo', async () => {
      const applied = await applyToPurchase();

      expect(applied).toEqual({
        id: 91,
        uuid: '00000000-0000-4000-8000-000000000001',
        number: 'RET-000001',
        amount: 200,
      });
      const params = insertCall()!.params;
      expect(params).toEqual(
        expect.arrayContaining([
          5, // store
          'RET-000001',
          'PURCHASE',
          RUC,
          '22',
          'Compra de bienes y servicios en general',
          0.02,
          1000,
          'DMI-2019-03',
          10000, // subtotal sin IVA, no el total de 11500
          10000, // base
          200, // monto
          '2026-12-08',
        ]),
      );
      expect(params).not.toContain(11500);
    });

    it('deja lo retenido en la compra, que baja lo pendiente', async () => {
      await applyToPurchase();
      const update = sqlCalls('SET withheld_amount')[0];
      expect(update.sql).toContain('purchases');
      expect(update.params).toEqual([40, 200]);
    });

    it('numera con la serie RET- de la sucursal principal', async () => {
      const sequences = (service as never as { sequences: { next: jest.Mock } })
        .sequences;
      await applyToPurchase();
      expect(sequences.next).toHaveBeenCalledWith(
        manager,
        5,
        1,
        'IR_WITHHOLDING',
        'RET-',
      );
    });

    it('el código del proveedor manda sobre el 22 por defecto', async () => {
      documentRow = purchaseRow({ supplier_default_code: '27' });
      const applied = await applyToPurchase();
      expect(applied.amount).toBe(1000);
    });

    it('una base menor con motivo se guarda con el motivo', async () => {
      await applyToPurchase({ baseAmount: 4000, reason: 'Parte es flete' });
      expect(insertCall()!.params).toEqual(
        expect.arrayContaining([4000, 80, 'Parte es flete']),
      );
    });
  });

  describe('errores', () => {
    it('tienda que no es agente retenedor', async () => {
      profile.isWithholdingAgent = false;
      await expect(applyToPurchase()).rejects.toThrow(
        'Tu tienda no está habilitada para retener: no está marcada como agente retenedor.',
      );
      expect(insertCall()).toBeUndefined();
    });

    it('tienda de cuota fija no retiene', async () => {
      profile.fiscalRegime = FiscalRegime.CUOTA_FIJA;
      await expect(applyToPurchase()).rejects.toThrow(
        'su régimen no es general',
      );
    });

    it('base bajo el mínimo no se retiene ni se fuerza', async () => {
      documentRow = purchaseRow({ subtotal: '999.99', total: '999.99' });
      await expect(applyToPurchase({ reason: 'forzar igual' })).rejects.toThrow(
        'La base C$999.99 está por debajo del mínimo de C$1,000 del código 22: no se retiene.',
      );
    });

    it('proveedor sin RUC ni cédula', async () => {
      documentRow = purchaseRow({ party_tax_id: null });
      await expect(applyToPurchase()).rejects.toThrow(
        'Distribuidora S.A. no tiene RUC ni cédula: la constancia de retención lo exige.',
      );
    });

    it('proveedor de cuota fija sin motivo', async () => {
      documentRow = purchaseRow({ supplier_regime: FiscalRegime.CUOTA_FIJA });
      await expect(applyToPurchase()).rejects.toThrow(
        'Este proveedor no lleva retención (cuota fija). Para retener igual, escribí el motivo.',
      );
    });

    it('proveedor exento sin motivo, y con motivo se puede forzar', async () => {
      documentRow = purchaseRow({ is_supplier_exempt: true });
      await expect(applyToPurchase()).rejects.toThrow(
        'Este proveedor no lleva retención (exento).',
      );
      const applied = await applyToPurchase({ reason: 'Constancia vencida' });
      expect(applied.amount).toBe(200);
    });

    it('base distinta del subtotal sin motivo', async () => {
      await expect(applyToPurchase({ baseAmount: 5000 })).rejects.toThrow(
        'Escribí por qué la base difiere del subtotal.',
      );
    });

    it('un motivo de menos de 4 caracteres no vale', async () => {
      await expect(
        applyToPurchase({ baseAmount: 5000, reason: 'abc' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('retención mayor que lo pendiente', async () => {
      documentRow = purchaseRow({ paid_total: '11450.00' });
      await expect(applyToPurchase()).rejects.toThrow(
        'La retención de C$200.00 supera lo pendiente (C$50.00).',
      );
    });

    it('un documento anulado no admite retención', async () => {
      documentRow = purchaseRow({ status: 'CANCELLED' });
      await expect(applyToPurchase()).rejects.toThrow(BadRequestException);
    });

    it('el documento ya tiene una retención activa: 409 con su número', async () => {
      existing = activeRow();
      await expect(applyToPurchase()).rejects.toThrow(ConflictException);
      await expect(applyToPurchase()).rejects.toThrow(
        'FC-000001 ya tiene la retención RET-000001.',
      );
      expect(insertCall()).toBeUndefined();
    });

    it('dos peticiones a la vez: el índice único responde 409', async () => {
      insertError = Object.assign(new Error('dup'), { code: '23505' });
      await expect(applyToPurchase()).rejects.toThrow(ConflictException);
    });
  });

  describe('aplicar a un gasto', () => {
    beforeEach(() => {
      documentRow = expenseRow();
    });

    it('usa la base sin IVA del gasto y la guarda como retención del gasto', async () => {
      const applied = await service.applyToExpense(manager as never, {
        documentId: 60,
        storeId: 5,
        input: {},
        userId: 9,
        withheldOn: '2026-12-08',
      });
      expect(applied.amount).toBe(100);
      expect(insertCall()!.params).toEqual(
        expect.arrayContaining(['EXPENSE', null, 60]),
      );
      expect(sqlCalls('SET withheld_amount')[0].sql).toContain('expenses');
    });

    it('un gasto en borrador no se retiene', async () => {
      documentRow = expenseRow({ status: 'DRAFT' });
      await expect(
        service.applyToExpense(manager as never, {
          documentId: 60,
          storeId: 5,
          input: {},
          userId: 9,
          withheldOn: '2026-12-08',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('anular a mano', () => {
    beforeEach(() => {
      lockedRow = activeRow();
      documentRow = purchaseRow({
        withheld_amount: '200.00',
        paid_total: '5000.00',
      });
    });

    it('en una compra sube la deuda con WITHHOLDING_VOID y recalcula el crédito', async () => {
      const result = await service.voidByUuid(
        SCOPE,
        9,
        'ret-uuid',
        'Se retuvo de más',
      );

      expect(unwithhold).toHaveBeenCalledWith(
        manager,
        expect.objectContaining({
          amount: 200,
          purchaseId: 40,
          irWithholdingId: 90,
          reference: 'RET-000001',
        }),
      );
      const marked = sqlCalls("SET status = 'VOIDED'")[0];
      expect(marked.params).toEqual([90, '2026-12-20', 'Se retuvo de más', 9]);
      expect(sqlCalls('SET withheld_amount = 0')[0].sql).toContain('purchases');
      expect(sqlCalls('SET credit_amount')).toHaveLength(1);
      expect(result.message).toContain('RET-000001 anulada');
    });

    it('en un gasto recalcula lo pagado y pendiente sin tocar la cuenta del proveedor', async () => {
      lockedRow = activeRow({
        source_type: 'EXPENSE',
        purchase_id: null,
        expense_id: '60',
        supplier_id: null,
      });
      documentRow = expenseRow();

      await service.voidByUuid(SCOPE, 9, 'ret-uuid', 'Error de captura');

      expect(unwithhold).not.toHaveBeenCalled();
      expect(sqlCalls('SET paid_total')).toHaveLength(1);
    });

    it('orden de locks: lee la retención sin bloquear, bloquea el documento y después la retención', async () => {
      await service.voidByUuid(SCOPE, 9, 'ret-uuid', 'Error de captura');
      const order = calls.map((call) => call.sql);
      const firstRead = order.findIndex((sql) =>
        sql.includes('FROM ir_withholdings w'),
      );
      const documentLock = order.findIndex((sql) =>
        sql.includes('FOR UPDATE OF d'),
      );
      const withholdingLock = order.findIndex(
        (sql) =>
          sql.includes('FROM ir_withholdings w') && sql.includes('FOR UPDATE'),
      );
      expect(order[firstRead]).not.toContain('FOR UPDATE');
      expect(documentLock).toBeGreaterThan(firstRead);
      expect(withholdingLock).toBeGreaterThan(documentLock);
    });

    it('motivo de menos de 4 caracteres', async () => {
      await expect(
        service.voidByUuid(SCOPE, 9, 'ret-uuid', 'no'),
      ).rejects.toThrow('Escribí por qué se anula la retención.');
    });

    it('ya anulada', async () => {
      lockedRow = activeRow({ status: 'VOIDED' });
      await expect(
        service.voidByUuid(SCOPE, 9, 'ret-uuid', 'otra vez'),
      ).rejects.toThrow('Esa retención ya estaba anulada.');
    });

    it('de otra tienda o inexistente: 404', async () => {
      lockedRow = null;
      await expect(
        service.voidByUuid(SCOPE, 9, 'ret-uuid', 'no existe'),
      ).rejects.toThrow(NotFoundException);
    });

    it('con la factura anulada ya no se anula a mano', async () => {
      documentRow = purchaseRow({ status: 'CANCELLED' });
      await expect(
        service.voidByUuid(SCOPE, 9, 'ret-uuid', 'tarde ya'),
      ).rejects.toThrow(BadRequestException);
      expect(unwithhold).not.toHaveBeenCalled();
    });
  });

  describe('anular con la factura', () => {
    it('anula la activa y deja lo retenido en cero, sin tocar la cuenta', async () => {
      existing = activeRow();
      const voided = await service.voidActiveForDocument(manager as never, {
        sourceType: IrWithholdingSourceType.PURCHASE,
        documentId: 40,
        reason: 'Factura anulada: error',
        userId: 9,
        voidedOn: '2026-12-20',
      });
      expect(voided!.number).toBe('RET-000001');
      expect(sqlCalls('SET withheld_amount = 0')).toHaveLength(1);
      expect(unwithhold).not.toHaveBeenCalled();
    });

    it('sin retención activa no hace nada', async () => {
      const voided = await service.voidActiveForDocument(manager as never, {
        sourceType: IrWithholdingSourceType.PURCHASE,
        documentId: 40,
        reason: 'Factura anulada: error',
        userId: 9,
        voidedOn: '2026-12-20',
      });
      expect(voided).toBeNull();
      expect(sqlCalls("SET status = 'VOIDED'")).toHaveLength(0);
    });
  });

  describe('devolución sobre una factura con retención', () => {
    const reissue = (returnSubtotal: number) =>
      service.reissueForReturn(manager as never, {
        purchaseId: 40,
        storeId: 5,
        returnNumber: 'DC-000001',
        returnSubtotal,
        userId: 9,
        date: '2026-12-20',
      });

    it('reemite sobre la base reducida en proporción y enlaza la anterior', async () => {
      existing = activeRow();
      returnedSum = '2500'; // se devolvió el 25 % del subtotal de 10,000

      const { voided, issued } = await reissue(2500);

      expect(voided!.amount).toBe(200);
      expect(issued!.amount).toBe(150); // 7,500 × 2 %
      const params = insertCall()!.params;
      expect(params).toEqual(
        expect.arrayContaining([7500, 150, '2026-12-20', 90]),
      );
    });

    it('con una devolución anterior no reduce dos veces sobre el original', async () => {
      // La activa ya es una reemisión sobre 7,500 tras devolver 2,500.
      existing = activeRow({ base_amount: '7500.00', amount: '150.00' });
      returnedSum = '5000'; // ahora se devuelven otros 2,500

      const { issued } = await reissue(2500);

      // 7,500 × (5,000 / 7,500) = 5,000 → 100.
      expect(issued!.amount).toBe(100);
    });

    it('si la base nueva queda bajo el mínimo solo se anula', async () => {
      existing = activeRow({
        document_subtotal: '1500.00',
        base_amount: '1500.00',
        amount: '30.00',
      });
      returnedSum = '600'; // quedan 900 < 1,000

      const { voided, issued } = await reissue(600);

      expect(voided).not.toBeNull();
      expect(issued).toBeNull();
      expect(insertCall()).toBeUndefined();
    });

    it('si se devuelve todo solo se anula', async () => {
      existing = activeRow();
      returnedSum = '10000';

      const { issued } = await reissue(10000);
      expect(issued).toBeNull();
    });

    it('sin retención activa no toca nada', async () => {
      const result = await reissue(2500);
      expect(result).toEqual({ voided: null, issued: null });
      expect(sqlCalls("SET status = 'VOIDED'")).toHaveLength(0);
    });
  });
});
