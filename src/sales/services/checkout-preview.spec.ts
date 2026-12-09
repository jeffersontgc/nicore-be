import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { PostingService } from '../../accounting/services/posting.service';
import { CashSessionsService } from '../../cash-registers/services/cash-sessions.service';
import { CustomerCreditService } from '../../customers/services/customer-credit.service';
import { InventoryPostingService } from '../../inventory/services/inventory-posting.service';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import { DiscountType, PaymentMethodType } from '../../utils/enums';
import { CreateSaleInput } from '../dto/create-sale.input';
import { CheckoutService } from './checkout.service';
import { InvoiceIssuerService } from './invoice-issuer.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));

const STORE_UUID = '11111111-1111-4111-8111-111111111111';
const BRANCH_UUID = '22222222-2222-4222-8222-222222222222';
const OMEGA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EXENTO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PAYMENT_METHOD_UUID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

interface TaxFixture {
  isInclusive: boolean;
}

const scope = { requestedStoreId: 5 } as never;

const buildInput = (
  overrides: Partial<CreateSaleInput> = {},
): CreateSaleInput => ({
  storeUuid: STORE_UUID,
  branchUuid: BRANCH_UUID,
  items: [
    { variantUuid: OMEGA, quantity: 2 },
    { variantUuid: EXENTO, quantity: 1 },
  ],
  ...overrides,
});

describe('CheckoutService · previewSale', () => {
  let service: CheckoutService;
  let query: jest.Mock;
  let transaction: jest.Mock;
  let requireOpenSession: jest.Mock;

  /** Catálogo: Omega C$200 con IVA 15 %, producto exento C$100 sin impuesto. */
  const mockDatabase = (options: {
    taxEnabled: boolean;
    tax: TaxFixture;
  }) => {
    query.mockImplementation((sql: string) => {
      if (sql.includes('FROM stores s')) {
        return Promise.resolve([
          {
            currency_code: 'NIO',
            tax_enabled: options.taxEnabled,
            allow_negative_stock: true,
            allow_credit_sales: false,
            default_credit_limit: '0',
            branch_id: '7',
          },
        ]);
      }
      if (sql.includes('FROM product_variants pv')) {
        return Promise.resolve([
          {
            id: '1',
            uuid: OMEGA,
            sku: 'OMG',
            variant_name: null,
            product_name: 'Omega',
            base_price: '200',
            cost_price: '50',
          },
          {
            id: '2',
            uuid: EXENTO,
            sku: 'EXE',
            variant_name: null,
            product_name: 'Exento',
            base_price: '100',
            cost_price: '40',
          },
        ]);
      }
      if (sql.includes('FROM product_variant_taxes')) {
        return Promise.resolve([
          {
            product_variant_id: '1',
            tax_id: '10',
            name: 'IVA 15%',
            rate: '0.15',
            is_inclusive: options.tax.isInclusive,
            classification: 'GRAVADO',
          },
        ]);
      }
      if (sql.includes('FROM payment_methods')) {
        return Promise.resolve([
          {
            id: '3',
            uuid: PAYMENT_METHOD_UUID,
            name: 'Efectivo',
            type: PaymentMethodType.CASH,
            requires_reference: false,
          },
        ]);
      }
      return Promise.resolve([]);
    });
  };

  beforeEach(async () => {
    query = jest.fn();
    transaction = jest.fn();
    requireOpenSession = jest.fn().mockResolvedValue({ id: 9, uuid: 's-1' });

    const module = await Test.createTestingModule({
      providers: [
        CheckoutService,
        { provide: getDataSourceToken(), useValue: { query, transaction } },
        {
          provide: DocumentSequencesService,
          useValue: { next: jest.fn().mockResolvedValue('V-1') },
        },
        {
          provide: InventoryPostingService,
          useValue: { postSaleOut: jest.fn() },
        },
        { provide: CustomerCreditService, useValue: {} },
        {
          provide: CashSessionsService,
          useValue: { requireOpenSession, postSaleCash: jest.fn() },
        },
        { provide: PostingService, useValue: {} },
        { provide: InvoiceIssuerService, useValue: {} },
      ],
    }).compile();
    service = module.get(CheckoutService);
  });

  it('exclusivo: 2 x 200 gravado 15 % + 1 x 100 exento = subtotal 500, impuesto 60, total 560', async () => {
    mockDatabase({ taxEnabled: true, tax: { isInclusive: false } });

    const preview = await service.previewSale(scope, buildInput());

    expect(preview).toMatchObject({
      subtotal: 500,
      discountTotal: 0,
      taxTotal: 60,
      total: 560,
    });
    expect(preview.lines).toEqual([
      { variantUuid: OMEGA, quantity: 2, subtotal: 400, taxAmount: 60, total: 460 },
      { variantUuid: EXENTO, quantity: 1, subtotal: 100, taxAmount: 0, total: 100 },
    ]);
  });

  it('inclusivo: el impuesto sale hacia atrás y el total no cambia', async () => {
    mockDatabase({ taxEnabled: true, tax: { isInclusive: true } });

    const preview = await service.previewSale(scope, buildInput());

    expect(preview.total).toBe(500);
    expect(preview.taxTotal).toBe(52.17);
    expect(preview.subtotal).toBe(447.83);
  });

  it('tienda con tax_enabled=false: sin impuesto', async () => {
    mockDatabase({ taxEnabled: false, tax: { isInclusive: false } });

    const preview = await service.previewSale(scope, buildInput());

    expect(preview).toMatchObject({ subtotal: 500, taxTotal: 0, total: 500 });
  });

  it('no escribe en la base ni exige caja abierta', async () => {
    mockDatabase({ taxEnabled: true, tax: { isInclusive: false } });

    await service.previewSale(scope, buildInput());

    expect(transaction).not.toHaveBeenCalled();
    expect(requireOpenSession).not.toHaveBeenCalled();
    const writes = query.mock.calls.filter(([sql]: [string]) =>
      /^\s*(INSERT|UPDATE|DELETE)/i.test(sql),
    );
    expect(writes).toEqual([]);
  });

  it('descuento de la venta prorrateado: el total de la vista previa es el que cobra createSale', async () => {
    mockDatabase({ taxEnabled: true, tax: { isInclusive: false } });
    const discount = { discountType: DiscountType.PERCENTAGE, value: 10 };

    const preview = await service.previewSale(scope, buildInput({ discount }));

    // 10 % de 500 = 50: Omega 400 -> 360 (+54 IVA), exento 100 -> 90.
    expect(preview).toMatchObject({
      subtotal: 450,
      discountTotal: 50,
      taxTotal: 54,
      total: 504,
    });

    const savedSales: Array<Record<string, unknown>> = [];
    const manager = {
      create: (_entity: unknown, data: Record<string, unknown>) => data,
      save: jest.fn((row: Record<string, unknown>) => {
        if ('saleNumber' in row) savedSales.push(row);
        return Promise.resolve({ ...row, id: 1 });
      }),
      query: jest.fn().mockResolvedValue([]),
    };
    transaction.mockImplementation(
      (callback: (m: typeof manager) => Promise<unknown>) => callback(manager),
    );

    const receipt = await service.createSale(
      scope,
      1,
      1,
      buildInput({
        discount,
        payments: [{ paymentMethodUuid: PAYMENT_METHOD_UUID, amount: 504 }],
      }),
    );

    expect(receipt.total).toBe(preview.total);
    expect(receipt.taxTotal).toBe(preview.taxTotal);
    expect(receipt.subtotal).toBe(preview.subtotal);
    expect(receipt.discountTotal).toBe(preview.discountTotal);
  });

  it('un descuento mayor que el total falla igual que al cobrar', async () => {
    mockDatabase({ taxEnabled: true, tax: { isInclusive: false } });

    await expect(
      service.previewSale(
        scope,
        buildInput({
          discount: { discountType: DiscountType.FIXED, value: 9999 },
        }),
      ),
    ).rejects.toThrow('El descuento no puede pasar del total');
  });
});
