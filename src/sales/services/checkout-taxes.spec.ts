import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { PostingService } from '../../accounting/services/posting.service';
import { CashSessionsService } from '../../cash-registers/services/cash-sessions.service';
import { CustomerCreditService } from '../../customers/services/customer-credit.service';
import { InventoryPostingService } from '../../inventory/services/inventory-posting.service';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import { TaxClassification } from '../../utils/enums';
import { SaleItemTax } from '../entities/sale-item-tax.entity';
import { CheckoutService } from './checkout.service';
import { InvoiceIssuerService } from './invoice-issuer.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));

interface TestTax {
  id: number;
  name: string;
  rate: number;
  inclusive: boolean;
  classification: TaxClassification;
}
interface TestVariant {
  id: number;
  uuid: string;
  sku: string;
  name: string;
  basePrice: number;
  costPrice: number;
  taxes: TestTax[];
}
interface PricedTestLine {
  variant: TestVariant;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  subtotal: number;
  taxAmount: number;
  total: number;
  taxes: Array<{
    taxId: number;
    name: string;
    rate: number;
    classification: TaxClassification;
    amount: number;
  }>;
}
interface CheckoutInternals {
  priceLines: (ctx: unknown, input: unknown) => Promise<PricedTestLine[]>;
  writeLines: (
    manager: unknown,
    ctx: unknown,
    saleId: number,
    lines: PricedTestLine[],
    userId: number,
    options: { postInventory: boolean },
  ) => Promise<void>;
  loadVariants: jest.Mock;
}

const IVA: TestTax = {
  id: 1,
  name: 'IVA 15%',
  rate: 0.15,
  inclusive: true,
  classification: TaxClassification.GRAVADO,
};
const EXENTO: TestTax = {
  id: 2,
  name: 'Exento',
  rate: 0,
  inclusive: false,
  classification: TaxClassification.EXENTO,
};

const variant = (id: number, price: number, taxes: TestTax[]): TestVariant => ({
  id,
  uuid: `v${id}`,
  sku: `S${id}`,
  name: `Prod ${id}`,
  basePrice: price,
  costPrice: 1,
  taxes,
});

const CTX = { storeId: 5, branchId: 7, taxEnabled: true };

describe('CheckoutService · impuestos con clasificación', () => {
  let service: CheckoutService;
  let internals: CheckoutInternals;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        CheckoutService,
        { provide: getDataSourceToken(), useValue: {} },
        { provide: DocumentSequencesService, useValue: {} },
        {
          provide: InventoryPostingService,
          useValue: { postSaleOut: jest.fn() },
        },
        { provide: CustomerCreditService, useValue: {} },
        { provide: CashSessionsService, useValue: {} },
        { provide: PostingService, useValue: {} },
        { provide: InvoiceIssuerService, useValue: {} },
      ],
    }).compile();
    service = module.get(CheckoutService);
    internals = service as unknown as CheckoutInternals;
  });

  const price = (variants: TestVariant[], quantities: number[]) => {
    internals.loadVariants = jest
      .fn()
      .mockResolvedValue(new Map(variants.map((v) => [v.uuid, v])));
    return internals.priceLines(CTX, {
      items: variants.map((v, index) => ({
        variantUuid: v.uuid,
        quantity: quantities[index],
      })),
    });
  };

  it('regresión pulpería: 2 gaseosas gravadas + 3 lb de arroz sin impuesto = C$167 con IVA C$12', async () => {
    const lines = await price(
      [variant(1, 46, [IVA]), variant(2, 25, [])],
      [2, 3],
    );
    expect(lines.reduce((sum, l) => sum + l.total, 0)).toBe(167);
    expect(lines.reduce((sum, l) => sum + l.taxAmount, 0)).toBe(12);
    expect(lines[0].taxes).toEqual([
      expect.objectContaining({
        classification: TaxClassification.GRAVADO,
        amount: 12,
      }),
    ]);
    expect(lines[1].taxes).toEqual([]);
  });

  it('una variante con impuesto EXENTO escribe fila con monto 0 y no cambia los totales', async () => {
    const [line] = await price([variant(3, 50, [EXENTO])], [2]);
    expect(line.total).toBe(100);
    expect(line.taxAmount).toBe(0);
    expect(line.taxes).toEqual([
      expect.objectContaining({
        taxId: 2,
        rate: 0,
        classification: TaxClassification.EXENTO,
        amount: 0,
      }),
    ]);
  });

  it('writeLines persiste taxClassification de cada fila', async () => {
    const lines = await price(
      [variant(1, 46, [IVA]), variant(3, 50, [EXENTO])],
      [1, 1],
    );
    const saved: Array<Record<string, unknown>> = [];
    const manager = {
      create: (entity: unknown, data: Record<string, unknown>) => ({
        entity,
        ...data,
      }),
      save: jest.fn((row: { entity: unknown } & Record<string, unknown>) => {
        if (row.entity === SaleItemTax) saved.push(row);
        return Promise.resolve({ ...row, id: 99 });
      }),
    };

    await internals.writeLines(manager, CTX, 1, lines, 1, {
      postInventory: false,
    });

    expect(saved.map((row) => row.taxClassification)).toEqual([
      TaxClassification.GRAVADO,
      TaxClassification.EXENTO,
    ]);
    expect(saved.map((row) => row.taxAmount)).toEqual([6, 0]);
  });
});
