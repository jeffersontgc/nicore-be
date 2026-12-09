import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { CashSessionsService } from '../../cash-registers/services/cash-sessions.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { InventoryPostingService } from '../../inventory/services/inventory-posting.service';
import { IrWithholdingsService } from '../../ir-withholdings/services/ir-withholdings.service';
import { loadVariantTaxes } from '../../stores/fiscal/purchase-vat.queries';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import { SupplierAccountService } from '../../suppliers/services/supplier-account.service';
import {
  FiscalRegime,
  IrWithholdingSourceType,
  PurchaseStatus,
} from '../../utils/enums';
import { Purchase } from '../entities/purchase.entity';
import { PurchaseBillingService } from './purchase-billing.service';
import { PurchaseContextService } from './purchase-context.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('../../stores/fiscal/purchase-vat.queries', () => ({
  loadCatalogTaxes: jest.fn().mockResolvedValue(new Map()),
  loadVariantTaxes: jest.fn(),
}));

const SCOPE = new TenantScope(1, 1, [5], 5);

const baseContext = {
  storeId: 5,
  branchId: 7,
  currencyCode: 'NIO',
  taxEnabled: true,
  storeRegime: FiscalRegime.GENERAL,
  today: '2026-12-08',
};
const supplier = {
  id: 3,
  uuid: 'sup',
  name: 'Distribuidora',
  legalName: 'Distribuidora S.A.',
  taxId: 'J0310000000001',
  fiscalRegime: FiscalRegime.GENERAL,
  paymentTermsDays: 0,
  creditLimit: 0,
};

/** Cuántas veces y en qué orden se llamó a cada pieza de la cuenta. */
const orderOf = (mock: jest.Mock) => mock.mock.invocationCallOrder[0];

describe('PurchaseBillingService · retención IR', () => {
  let service: PurchaseBillingService;
  let charge: jest.Mock;
  let settle: jest.Mock;
  let lockAccount: jest.Mock;
  let withhold: jest.Mock;
  let unwithhold: jest.Mock;
  let reverse: jest.Mock;
  let credit: jest.Mock;
  let applyToPurchase: jest.Mock;
  let voidActiveForDocument: jest.Mock;
  let reissueForReturn: jest.Mock;
  let update: jest.Mock;
  let findOne: jest.Mock;
  let managerQuery: jest.Mock;
  let purchaseState: Record<string, unknown>;

  const withholdingOf = (amount: number, number = 'RET-000012') => ({
    id: 90,
    uuid: 'ret-uuid',
    number,
    amount,
  });

  beforeEach(async () => {
    charge = jest.fn().mockResolvedValue(undefined);
    settle = jest.fn().mockResolvedValue(undefined);
    lockAccount = jest.fn().mockResolvedValue({ id: 1 });
    withhold = jest.fn().mockResolvedValue(undefined);
    unwithhold = jest.fn().mockResolvedValue(undefined);
    reverse = jest.fn().mockResolvedValue(undefined);
    credit = jest.fn().mockResolvedValue(undefined);
    applyToPurchase = jest.fn().mockResolvedValue(withholdingOf(200));
    voidActiveForDocument = jest.fn().mockResolvedValue(null);
    reissueForReturn = jest
      .fn()
      .mockResolvedValue({ voided: null, issued: null });
    managerQuery = jest.fn().mockResolvedValue([]);

    purchaseState = {
      id: 40,
      uuid: 'purchase-uuid',
      storeBranchId: 7,
      supplierId: 3,
      purchaseNumber: 'FC-000001',
      currencyCode: 'NIO',
      status: PurchaseStatus.CREDIT,
      total: '10000.00',
      paidTotal: '0.00',
      withheldAmount: '0.00',
      creditAmount: '10000.00',
    };
    findOne = jest.fn(() => Promise.resolve({ ...purchaseState }));
    // El estado de la compra sigue a lo que el servicio le escribe, para
    // probar secuencias de pagos y no solo llamadas sueltas.
    update = jest.fn((_entity: unknown, _id: number, patch: object) => {
      purchaseState = { ...purchaseState, ...patch };
      return Promise.resolve();
    });

    const manager = {
      create: (_entity: unknown, data: object) => ({ ...data }),
      save: jest.fn((row: object) =>
        Promise.resolve({ ...row, id: 40, uuid: 'doc-uuid' }),
      ),
      insert: jest.fn().mockResolvedValue({ identifiers: [{ id: 500 }] }),
      update,
      query: managerQuery,
      findOne,
    };

    const module = await Test.createTestingModule({
      providers: [
        PurchaseBillingService,
        {
          provide: getDataSourceToken(),
          useValue: {
            transaction: (cb: (m: unknown) => unknown) => cb(manager),
          },
        },
        {
          provide: PurchaseContextService,
          useValue: {
            load: jest.fn(() => Promise.resolve(baseContext)),
            supplier: jest.fn(() => Promise.resolve(supplier)),
            variants: jest.fn((_m, _s, uuids: string[]) =>
              Promise.resolve(
                new Map(
                  uuids.map((uuid) => [
                    uuid,
                    { id: 100, uuid, sku: 'S', name: 'P', costPrice: 10 },
                  ]),
                ),
              ),
            ),
            assertNoRepeats: jest.fn(),
            singleStoreId: jest.fn(() => 5),
            round: (value: number) => Math.round(value * 100) / 100,
            formatCordobas: (value: number) => `C$ ${value}`,
          },
        },
        {
          provide: DocumentSequencesService,
          useValue: { next: jest.fn().mockResolvedValue('FC-000001') },
        },
        {
          provide: InventoryPostingService,
          useValue: { postPurchaseReturnOut: jest.fn() },
        },
        {
          provide: SupplierAccountService,
          useValue: {
            lockAccount,
            charge,
            settle,
            withhold,
            unwithhold,
            reverse,
            credit,
          },
        },
        { provide: CashSessionsService, useValue: {} },
        {
          provide: IrWithholdingsService,
          useValue: {
            applyToPurchase,
            voidActiveForDocument,
            reissueForReturn,
            todayInStore: jest.fn().mockResolvedValue('2026-12-20'),
          },
        },
      ],
    }).compile();
    service = module.get(PurchaseBillingService);
    (loadVariantTaxes as jest.Mock).mockResolvedValue(new Map());
  });

  const invoice = (overrides: Record<string, unknown> = {}) =>
    service.createInvoice(SCOPE, 9, {
      storeUuid: 's',
      branchUuid: 'b',
      supplierUuid: 'sup',
      supplierInvoiceNumber: 'FAC-1',
      purchaseDate: '2026-12-08',
      // 10 × 1,000 sin IVA: base de la retención 10,000.
      lines: [
        { variantUuid: 'v1', quantity: 10, unitCost: 1000, taxUuids: [] },
      ],
      ...overrides,
    });

  const pay = (amount: number, withHolding?: Record<string, unknown>) =>
    service.pay(SCOPE, 9, {
      storeUuid: 's',
      uuid: 'purchase-uuid',
      amount,
      ...(withHolding && { irWithholding: withHolding }),
    });

  describe('al registrar la factura', () => {
    it('lo que queda a crédito es total − pagado − retenido, con la fecha de la factura', async () => {
      const result = await invoice({ irWithholding: {} });

      expect(applyToPurchase).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          documentId: 40,
          storeId: 5,
          withheldOn: '2026-12-08',
        }),
      );
      expect(update).toHaveBeenCalledWith(Purchase, 40, {
        creditAmount: 9800,
        status: PurchaseStatus.CREDIT,
      });
      expect(charge).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ amount: 9800 }),
      );
      expect(result.message).toContain('Retención RET-000012 por C$200.00.');
    });

    it('con pago inicial: crédito = total − pagado − retenido', async () => {
      await invoice({ paidNow: 3000, irWithholding: {} });
      expect(charge).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ amount: 6800 }),
      );
      expect(update).toHaveBeenCalledWith(
        Purchase,
        40,
        expect.objectContaining({ creditAmount: 6800 }),
      );
    });

    it('si pagado + retenido cubre la factura queda PAID y no carga la cuenta', async () => {
      applyToPurchase.mockResolvedValue(withholdingOf(200));
      await invoice({ paidNow: 9800, irWithholding: {} });
      expect(update).toHaveBeenCalledWith(Purchase, 40, {
        creditAmount: 0,
        status: PurchaseStatus.PAID,
      });
      expect(charge).not.toHaveBeenCalled();
    });

    it('sin irWithholding no se retiene nada', async () => {
      await invoice();
      expect(applyToPurchase).not.toHaveBeenCalled();
      expect(charge).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ amount: 10000 }),
      );
    });

    it('si la retención falla (p. ej. proveedor sin RUC) la factura no se escribe', async () => {
      applyToPurchase.mockRejectedValue(
        new BadRequestException('sin RUC ni cédula'),
      );
      await expect(invoice({ irWithholding: {} })).rejects.toThrow(
        'sin RUC ni cédula',
      );
      expect(charge).not.toHaveBeenCalled();
    });
  });

  describe('al pagar', () => {
    it('en una factura a crédito baja la cuenta con WITHHOLDING antes del pago', async () => {
      await pay(5000, {});

      expect(withhold).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          amount: 200,
          purchaseId: 40,
          irWithholdingId: 90,
          reference: 'RET-000012',
        }),
      );
      expect(orderOf(withhold)).toBeLessThan(orderOf(settle));
    });

    it('la retención de un pago lleva la fecha de hoy en la tienda', async () => {
      await pay(5000, {});
      expect(applyToPurchase).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ withheldOn: '2026-12-20' }),
      );
    });

    it('lo máximo que se puede pagar es lo pendiente menos la retención', async () => {
      await expect(pay(9800.01, {})).rejects.toThrow(
        'Solo quedan C$ 9800 pendientes de FC-000001.',
      );
      expect(settle).not.toHaveBeenCalled();

      await pay(9800, {});
      expect(update).toHaveBeenCalledWith(Purchase, 40, {
        paidTotal: 9800,
        creditAmount: 0,
        status: PurchaseStatus.PAID,
      });
    });

    it('regresión: pendiente == retención → monto 0 registra solo la retención y queda PAID', async () => {
      purchaseState = { ...purchaseState, paidTotal: '9800.00' };
      await pay(0, {});

      expect(withhold).toHaveBeenCalled();
      expect(settle).not.toHaveBeenCalled();
      expect(update).toHaveBeenCalledWith(Purchase, 40, {
        paidTotal: 9800,
        creditAmount: 0,
        status: PurchaseStatus.PAID,
      });
    });

    it('regresión: retención mayor que lo pendiente → 400 y no escribe', async () => {
      purchaseState = { ...purchaseState, paidTotal: '9900.00' };
      await expect(pay(0, {})).rejects.toThrow(
        'es mayor que lo pendiente de FC-000001',
      );
      expect(settle).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    });

    it('monto 0 sin retención → 400', async () => {
      await expect(pay(0)).rejects.toThrow('al menos 0.01');
      expect(applyToPurchase).not.toHaveBeenCalled();
    });

    it('la factura se lee con FOR UPDATE al pagar', async () => {
      await pay(5000, {});
      expect(findOne).toHaveBeenCalledWith(
        Purchase,
        expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
      );
    });

    it('un segundo pago que pide retención responde 409 y no paga', async () => {
      purchaseState = { ...purchaseState, withheldAmount: '200.00' };
      applyToPurchase.mockRejectedValue(
        new ConflictException('FC-000001 ya tiene la retención RET-000012.'),
      );
      await expect(pay(1000, {})).rejects.toThrow(ConflictException);
      expect(settle).not.toHaveBeenCalled();
    });

    it('un pago sin irWithholding sobre una factura ya retenida no la duplica', async () => {
      purchaseState = {
        ...purchaseState,
        withheldAmount: '200.00',
        creditAmount: '9800.00',
      };
      await pay(1000);
      expect(applyToPurchase).not.toHaveBeenCalled();
      expect(withhold).not.toHaveBeenCalled();
      expect(update).toHaveBeenCalledWith(Purchase, 40, {
        paidTotal: 1000,
        creditAmount: 8800,
        status: PurchaseStatus.PARTIALLY_PAID,
      });
    });

    it('pagos parciales: una sola retención y PAID cuando pagado + retenido = total', async () => {
      // Abono 1, con retención.
      await pay(3000, {});
      expect(purchaseState).toEqual(
        expect.objectContaining({
          paidTotal: 3000,
          creditAmount: 6800,
          status: PurchaseStatus.PARTIALLY_PAID,
        }),
      );

      // Lo que apply dejó escrito en la compra, como lo haría el servicio real.
      purchaseState = { ...purchaseState, withheldAmount: '200.00' };

      // Abono 2, sin retención.
      await pay(3000);
      expect(purchaseState).toEqual(
        expect.objectContaining({
          paidTotal: 6000,
          creditAmount: 3800,
          status: PurchaseStatus.PARTIALLY_PAID,
        }),
      );

      // Abono final.
      await pay(3800);
      expect(purchaseState).toEqual(
        expect.objectContaining({
          paidTotal: 9800,
          creditAmount: 0,
          status: PurchaseStatus.PAID,
        }),
      );

      expect(applyToPurchase).toHaveBeenCalledTimes(1);
      expect(withhold).toHaveBeenCalledTimes(1);
      expect(settle).toHaveBeenCalledTimes(3);
    });

    it('una factura cuyo pagado + retenido ya cubre el total está pagada', async () => {
      purchaseState = {
        ...purchaseState,
        paidTotal: '9800.00',
        withheldAmount: '200.00',
        creditAmount: '0.00',
      };
      await expect(pay(1)).rejects.toThrow('FC-000001 ya está pagada.');
    });
  });

  describe('al anular la factura', () => {
    beforeEach(() => {
      purchaseState = {
        ...purchaseState,
        withheldAmount: '200.00',
        creditAmount: '9800.00',
      };
    });

    it('anula la retención con el motivo de la factura y no escribe WITHHOLDING_VOID', async () => {
      await service.cancelInvoice(SCOPE, 9, 'purchase-uuid', 'Se duplicó');

      expect(voidActiveForDocument).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          sourceType: IrWithholdingSourceType.PURCHASE,
          documentId: 40,
          reason: 'Factura anulada: Se duplicó',
          voidedOn: '2026-12-20',
        }),
      );
      expect(unwithhold).not.toHaveBeenCalled();
    });

    it('orden de locks: la factura se bloquea antes que la cuenta del proveedor', async () => {
      await service.cancelInvoice(SCOPE, 9, 'purchase-uuid', 'Se duplicó');
      expect(findOne).toHaveBeenCalledWith(
        Purchase,
        expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
      );
      expect(orderOf(findOne)).toBeLessThan(orderOf(lockAccount));
    });

    it('revierte el crédito neto: el saldo del proveedor cierra en 0', async () => {
      await service.cancelInvoice(SCOPE, 9, 'purchase-uuid', 'Se duplicó');
      // Se cargó total − retenido (9,800) y se revierte exactamente eso.
      expect(reverse).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ amount: 9800 }),
      );
      expect(update).toHaveBeenCalledWith(
        Purchase,
        40,
        expect.objectContaining({
          status: PurchaseStatus.CANCELLED,
          creditAmount: 0,
        }),
      );
    });
  });

  describe('devolución', () => {
    const returnWith = (overrides: Record<string, unknown> = {}) =>
      service.createReturn(SCOPE, 9, {
        storeUuid: 's',
        branchUuid: 'b',
        supplierUuid: 'sup',
        reason: 'Mercadería dañada',
        lines: [{ variantUuid: 'v1', quantity: 2, unitCost: 1000 }],
        ...overrides,
      });

    beforeEach(() => {
      managerQuery.mockResolvedValue([
        {
          product_variant_id: '100',
          tax_id: null,
          tax_name: null,
          tax_rate: null,
          tax_classification: null,
        },
      ]);
    });

    it('orden de locks: la factura de origen se bloquea antes que la cuenta', async () => {
      reissueForReturn.mockResolvedValue({
        voided: { id: 90, amount: 200, number: 'RET-000012' },
        issued: withholdingOf(160, 'RET-000013'),
      });
      await returnWith({ purchaseUuid: 'purchase-uuid' });
      expect(findOne).toHaveBeenCalledWith(
        Purchase,
        expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
      );
      expect(orderOf(findOne)).toBeLessThan(orderOf(lockAccount));
    });

    it('enlazada a una factura con retención: anula y reemite, y la cuenta lo refleja', async () => {
      reissueForReturn.mockResolvedValue({
        voided: { id: 90, amount: 200, number: 'RET-000012' },
        issued: withholdingOf(160, 'RET-000013'),
      });

      await returnWith({ purchaseUuid: 'purchase-uuid' });

      expect(reissueForReturn).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          purchaseId: 40,
          returnNumber: expect.stringMatching(/^DC-|^FC-/) as string,
          returnSubtotal: 2000,
          date: '2026-12-08',
        }),
      );
      expect(unwithhold).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ amount: 200, irWithholdingId: 90 }),
      );
      expect(withhold).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ amount: 160, irWithholdingId: 90 }),
      );
      expect(orderOf(unwithhold)).toBeLessThan(orderOf(withhold));
      expect(
        (managerQuery.mock.calls as string[][]).some((call) =>
          call[0].includes('SET credit_amount'),
        ),
      ).toBe(true);
    });

    it('si solo se anula (base bajo el mínimo) no reemite en la cuenta', async () => {
      reissueForReturn.mockResolvedValue({
        voided: { id: 90, amount: 200, number: 'RET-000012' },
        issued: null,
      });
      await returnWith({ purchaseUuid: 'purchase-uuid' });
      expect(unwithhold).toHaveBeenCalledTimes(1);
      expect(withhold).not.toHaveBeenCalled();
    });

    it('sin retención activa en la factura no toca la cuenta', async () => {
      await returnWith({ purchaseUuid: 'purchase-uuid' });
      expect(unwithhold).not.toHaveBeenCalled();
      expect(withhold).not.toHaveBeenCalled();
    });

    it('una devolución sin factura de origen no toca ninguna retención', async () => {
      await returnWith();
      expect(reissueForReturn).not.toHaveBeenCalled();
    });
  });
});
