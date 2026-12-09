import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CashSessionsService } from '../../cash-registers/services/cash-sessions.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { InventoryPostingService } from '../../inventory/services/inventory-posting.service';
import { IrWithholdingsService } from '../../ir-withholdings/services/ir-withholdings.service';
import { loadVariantTaxes } from '../../stores/fiscal/purchase-vat.queries';
import { loadCatalogTaxes } from '../../stores/fiscal/purchase-vat.queries';
import type { CatalogTax } from '../../stores/fiscal/purchase-vat.rules';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import { SupplierAccountService } from '../../suppliers/services/supplier-account.service';
import {
  FiscalRegime,
  TaxClassification,
  VatCreditStatus,
} from '../../utils/enums';
import { CreatePurchaseInvoiceInput } from '../dto/purchase.input';
import { PurchaseItemTax } from '../entities/purchase-item-tax.entity';
import { PurchaseItem } from '../entities/purchase-item.entity';
import { PurchaseBillingService } from './purchase-billing.service';
import { PurchaseContextService } from './purchase-context.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('../../stores/fiscal/purchase-vat.queries', () => ({
  loadCatalogTaxes: jest.fn(),
  loadVariantTaxes: jest.fn(),
}));

const SCOPE = new TenantScope(1, 1, [5], 5);
const UUID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const VALID_RUC = 'J0310000000001';

const IVA: CatalogTax = {
  taxId: 1,
  uuid: UUID(1),
  name: 'IVA 15%',
  rate: 0.15,
  classification: TaxClassification.GRAVADO,
};
const EXENTO: CatalogTax = {
  taxId: 2,
  uuid: UUID(2),
  name: 'Exento',
  rate: 0,
  classification: TaxClassification.EXENTO,
};

const baseContext = {
  storeId: 5,
  branchId: 7,
  currencyCode: 'NIO',
  taxEnabled: true,
  storeRegime: FiscalRegime.GENERAL,
  today: '2026-12-08',
};
const baseSupplier = {
  id: 3,
  uuid: 'sup',
  name: 'Distribuidora',
  legalName: 'Distribuidora S.A.',
  taxId: VALID_RUC,
  fiscalRegime: null as FiscalRegime | null,
  paymentTermsDays: 0,
  creditLimit: 0,
};

describe('PurchaseBillingService · IVA por catálogo', () => {
  let service: PurchaseBillingService;
  let context: Record<string, jest.Mock>;
  let charge: jest.Mock;
  let credit: jest.Mock;
  let savedPurchase: Record<string, unknown>;
  let savedReturn: Record<string, unknown>;
  let savedReturnItems: Array<Record<string, unknown>>;
  let itemTaxRows: Array<Record<string, unknown>>;
  let itemRows: Array<Record<string, unknown>>;
  let managerQuery: jest.Mock;
  let findOne: jest.Mock;
  let ctx: typeof baseContext;
  let supplier: typeof baseSupplier;

  beforeEach(async () => {
    ctx = { ...baseContext };
    supplier = { ...baseSupplier };
    itemTaxRows = [];
    itemRows = [];
    savedPurchase = undefined as never;
    savedReturn = undefined as never;
    savedReturnItems = [];
    charge = jest.fn().mockResolvedValue(undefined);
    credit = jest.fn().mockResolvedValue(undefined);
    managerQuery = jest.fn().mockResolvedValue([]);
    findOne = jest.fn();

    context = {
      load: jest.fn(() => Promise.resolve(ctx)),
      supplier: jest.fn(() => Promise.resolve(supplier)),
      variants: jest.fn((_m, _s, uuids: string[]) =>
        Promise.resolve(
          new Map(
            uuids.map((uuid, index) => [
              uuid,
              {
                id: 100 + index,
                uuid,
                sku: `S${index}`,
                name: `P${index}`,
                costPrice: 10,
              },
            ]),
          ),
        ),
      ),
      assertNoRepeats: jest.fn(),
      singleStoreId: jest.fn(() => 5),
      round: jest.fn((v: number) => Math.round(v * 100) / 100),
      formatCordobas: jest.fn((v: number) => `C$ ${v}`),
    };

    let nextItemId = 500;
    const manager = {
      create: (_entity: unknown, data: object) => ({ ...data }),
      save: jest.fn((row: Record<string, unknown>) => {
        if ('supplierInvoiceNumber' in row || 'vatCreditStatus' in row) {
          if ('purchaseNumber' in row) savedPurchase = row;
          if ('returnNumber' in row) savedReturn = row;
        }
        if ('purchaseReturnId' in row) savedReturnItems.push(row);
        return Promise.resolve({ ...row, id: 40, uuid: 'doc-uuid' });
      }),
      insert: jest.fn((entity: unknown, row: Record<string, unknown>) => {
        if (entity === PurchaseItem) itemRows.push(row);
        if (entity === PurchaseItemTax) itemTaxRows.push(row);
        return Promise.resolve({ identifiers: [{ id: nextItemId++ }] });
      }),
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
        { provide: PurchaseContextService, useValue: context },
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
            lockAccount: jest.fn().mockResolvedValue({ id: 1 }),
            charge,
            credit,
          },
        },
        { provide: CashSessionsService, useValue: {} },
        {
          provide: IrWithholdingsService,
          useValue: {
            reissueForReturn: jest
              .fn()
              .mockResolvedValue({ voided: null, issued: null }),
          },
        },
      ],
    }).compile();
    service = module.get(PurchaseBillingService);

    (loadCatalogTaxes as jest.Mock).mockImplementation(
      (_m, _s, uuids: string[]) =>
        Promise.resolve(
          new Map(
            [IVA, EXENTO]
              .filter((tax) => uuids.includes(tax.uuid))
              .map((tax) => [tax.uuid, tax]),
          ),
        ),
    );
    (loadVariantTaxes as jest.Mock).mockClear();
    (loadVariantTaxes as jest.Mock).mockResolvedValue(new Map([[100, [IVA]]]));
  });

  const invoice = (
    overrides: Record<string, unknown> = {},
    lineOverrides: Record<string, unknown> = {},
  ) =>
    service.createInvoice(SCOPE, 9, {
      storeUuid: 's',
      branchUuid: 'b',
      supplierUuid: 'sup',
      supplierInvoiceNumber: 'FAC-1',
      purchaseDate: '2026-12-08',
      lines: [
        { variantUuid: 'v1', quantity: 10, unitCost: 10, ...lineOverrides },
      ],
      ...overrides,
    });

  describe('createInvoice', () => {
    it('sin taxUuids usa los impuestos de la variante y escribe purchase_item_taxes con snapshot', async () => {
      await invoice();
      expect(savedPurchase).toEqual(
        expect.objectContaining({
          subtotal: 100,
          taxTotal: 15,
          total: 115,
          vatCreditStatus: VatCreditStatus.CREDITABLE,
          supplierTaxId: VALID_RUC,
          supplierName: 'Distribuidora S.A.',
          taxAdjustment: 0,
        }),
      );
      expect(itemRows[0]).toEqual(
        expect.objectContaining({ taxAmount: 15, subtotal: 100, total: 115 }),
      );
      expect(itemTaxRows).toEqual([
        {
          purchaseItemId: 500,
          taxId: 1,
          taxName: 'IVA 15%',
          taxRate: 0.15,
          taxClassification: TaxClassification.GRAVADO,
          taxAmount: 15,
        },
      ]);
    });

    it('[] va sin IVA, sin filas de impuesto y NO_VAT', async () => {
      await invoice({}, { taxUuids: [] });
      expect(savedPurchase).toEqual(
        expect.objectContaining({
          taxTotal: 0,
          total: 100,
          vatCreditStatus: VatCreditStatus.NO_VAT,
        }),
      );
      expect(itemTaxRows).toEqual([]);
    });

    it('taxUuids explícito manda sobre la variante', async () => {
      await invoice({}, { taxUuids: [UUID(2)] });
      expect(itemTaxRows).toEqual([
        expect.objectContaining({
          taxId: 2,
          taxClassification: TaxClassification.EXENTO,
          taxAmount: 0,
        }),
      ]);
      expect(savedPurchase.vatCreditStatus).toBe(VatCreditStatus.NO_VAT);
    });

    it('proveedor cuota fija: omitido → sin IVA; explícito → se calcula y queda SUPPLIER_CUOTA_FIJA', async () => {
      supplier.fiscalRegime = FiscalRegime.CUOTA_FIJA;
      await invoice();
      expect(savedPurchase.taxTotal).toBe(0);
      expect(loadVariantTaxes).not.toHaveBeenCalled();

      await invoice({}, { taxUuids: [UUID(1)] });
      expect(savedPurchase).toEqual(
        expect.objectContaining({
          taxTotal: 15,
          vatCreditStatus: VatCreditStatus.SUPPLIER_CUOTA_FIJA,
        }),
      );
    });

    it('tienda con tax_enabled=false → STORE_NOT_CREDITING', async () => {
      ctx.taxEnabled = false;
      await invoice();
      expect(savedPurchase.vatCreditStatus).toBe(
        VatCreditStatus.STORE_NOT_CREDITING,
      );
    });

    it('RUC legado inválido → NO_VALID_SUPPLIER_RUC', async () => {
      supplier.taxId = '123';
      await invoice();
      expect(savedPurchase.vatCreditStatus).toBe(
        VatCreditStatus.NO_VALID_SUPPLIER_RUC,
      );
    });

    it('sin número de factura → MISSING_DOCUMENT_NUMBER', async () => {
      await invoice({ supplierInvoiceNumber: undefined });
      expect(savedPurchase.vatCreditStatus).toBe(
        VatCreditStatus.MISSING_DOCUMENT_NUMBER,
      );
    });

    it('ajuste +0,03 cae en la fila gravada y total = subtotal + taxTotal', async () => {
      await invoice({ taxAdjustment: 0.03 });
      expect(savedPurchase).toEqual(
        expect.objectContaining({
          taxTotal: 15.03,
          taxAdjustment: 0.03,
          total: 115.03,
        }),
      );
      expect(itemTaxRows[0].taxAmount).toBe(15.03);
      expect(itemRows[0].taxAmount).toBe(15.03);
    });

    it('ajuste sin IVA que ajustar → 400', async () => {
      await expect(
        invoice({ taxAdjustment: 0.5 }, { taxUuids: [] }),
      ).rejects.toThrow(BadRequestException);
    });

    it('ajuste de 1,01 lo rechaza la validación del DTO', async () => {
      const dto = plainToInstance(CreatePurchaseInvoiceInput, {
        storeUuid: UUID(1),
        branchUuid: UUID(1),
        supplierUuid: UUID(1),
        taxAdjustment: 1.01,
        lines: [{ variantUuid: UUID(1), quantity: 1, unitCost: 1 }],
      });
      const errors = await validate(dto);
      expect(errors.map((e) => e.property)).toContain('taxAdjustment');
    });

    it('impuesto retirado o ajeno → 404 y no escribe la compra', async () => {
      (loadCatalogTaxes as jest.Mock).mockRejectedValue(
        new NotFoundException(
          `El impuesto ${UUID(9)} no existe o está retirado.`,
        ),
      );
      await expect(invoice({}, { taxUuids: [UUID(9)] })).rejects.toThrow(
        NotFoundException,
      );
      expect(savedPurchase).toBeUndefined();
    });

    it('fecha de la factura posterior al registro → 400', async () => {
      await expect(
        invoice({ supplierInvoiceDate: '2026-12-09' }),
      ).rejects.toThrow(
        new BadRequestException(
          'La fecha de la factura no puede ser posterior a la de registro.',
        ),
      );
    });

    it('sin fecha de registro usa el hoy de la tienda, no el día UTC', async () => {
      // 8 dic, 18:10 en Managua = 9 dic, 00:10 UTC. La compra es del 8.
      jest.useFakeTimers({ now: new Date('2026-12-09T00:10:00Z') });
      try {
        await invoice({ purchaseDate: undefined });
      } finally {
        jest.useRealTimers();
      }
      expect(savedPurchase).toEqual(
        expect.objectContaining({ purchaseDate: '2026-12-08' }),
      );
    });

    it('sin fecha de registro, un papel con el día UTC (mañana en Managua) es posterior → 400', async () => {
      jest.useFakeTimers({ now: new Date('2026-12-09T00:10:00Z') });
      try {
        await expect(
          invoice({
            purchaseDate: undefined,
            supplierInvoiceDate: '2026-12-09',
          }),
        ).rejects.toThrow(BadRequestException);
      } finally {
        jest.useRealTimers();
      }
    });

    it('el cargo a la cuenta del proveedor es el total con IVA', async () => {
      await invoice();
      expect(charge).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ amount: 115 }),
      );
    });
  });

  describe('createReturn', () => {
    const returnInput = (overrides: Record<string, unknown> = {}) =>
      service.createReturn(SCOPE, 9, {
        storeUuid: 's',
        branchUuid: 'b',
        supplierUuid: 'sup',
        reason: 'Mercadería dañada',
        lines: [{ variantUuid: 'v1', quantity: 2, unitCost: 10 }],
        ...overrides,
      });

    it('sin compra de origen usa los impuestos de la variante, con IVA en total y deuda', async () => {
      await returnInput();
      expect(savedReturn).toEqual(
        expect.objectContaining({
          subtotal: 20,
          taxTotal: 3,
          total: 23,
          vatCreditStatus: VatCreditStatus.CREDITABLE,
        }),
      );
      expect(savedReturnItems[0]).toEqual(
        expect.objectContaining({ taxAmount: 3, subtotal: 20, total: 23 }),
      );
      expect(credit).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ amount: 23 }),
      );
    });

    it('con compra de origen usa las tasas congeladas de su línea y hereda el estado', async () => {
      findOne.mockResolvedValue({
        id: 40,
        vatCreditStatus: VatCreditStatus.SUPPLIER_CUOTA_FIJA,
      });
      managerQuery.mockResolvedValue([
        {
          product_variant_id: '100',
          tax_id: '9',
          tax_name: 'IVA viejo',
          tax_rate: '0.1000',
          tax_classification: TaxClassification.GRAVADO,
        },
      ]);
      await returnInput({ purchaseUuid: UUID(4) });
      expect(savedReturn).toEqual(
        expect.objectContaining({
          taxTotal: 2,
          total: 22,
          vatCreditStatus: VatCreditStatus.SUPPLIER_CUOTA_FIJA,
        }),
      );
    });

    it('línea exenta de la compra original (sin filas de impuesto) devuelve sin IVA', async () => {
      findOne.mockResolvedValue({
        id: 40,
        vatCreditStatus: VatCreditStatus.NO_VAT,
      });
      managerQuery.mockResolvedValue([
        {
          product_variant_id: '100',
          tax_id: null,
          tax_name: null,
          tax_rate: null,
          tax_classification: null,
        },
      ]);
      await returnInput({ purchaseUuid: UUID(4) });
      expect(savedReturn).toEqual(
        expect.objectContaining({
          taxTotal: 0,
          total: 20,
          vatCreditStatus: VatCreditStatus.NO_VAT,
        }),
      );
    });

    it('#6: una variante ajena a la compra de origen se rechaza (no queda CREDITABLE contra una compra NO_VAT)', async () => {
      findOne.mockResolvedValue({
        id: 40,
        vatCreditStatus: VatCreditStatus.NO_VAT,
      });
      managerQuery.mockResolvedValue([]);
      await expect(returnInput({ purchaseUuid: UUID(4) })).rejects.toThrow(
        /no está en la factura de origen/,
      );
      expect(savedReturn).toBeUndefined();
      expect(credit).not.toHaveBeenCalled();
    });
  });
});
