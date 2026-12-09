import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { PostingService } from '../../accounting/services/posting.service';
import { CashSessionsService } from '../../cash-registers/services/cash-sessions.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { CustomerCreditService } from '../../customers/services/customer-credit.service';
import { InventoryPostingService } from '../../inventory/services/inventory-posting.service';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import {
  CashSessionStatus,
  DocumentType,
  FiscalRegime,
  PaymentMethodType,
  SaleStatus,
} from '../../utils/enums';
import { RUC_FORMAT_MESSAGE } from '../../utils/ruc';
import { CreateSaleInput } from '../dto/create-sale.input';
import { Sale } from '../entities/sale.entity';
import { CheckoutService } from './checkout.service';
import {
  INVOICE_ERROR_NO_SERIES,
  InvoiceIssuerService,
} from './invoice-issuer.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));

const SCOPE = new TenantScope(1, 1, [5], 5);
const CUSTOMER_RUC = 'J0310000000002';

const AVAILABLE_ISSUER = {
  isAvailable: true,
  unavailableReason: null,
  series: 'A',
  fiscalRegime: FiscalRegime.GENERAL,
  dgiAuthorizationNumber: 'AUT-1',
  dgiAuthorizationDate: '2026-01-15',
};

const saleInput = (
  overrides: Partial<CreateSaleInput> = {},
): CreateSaleInput => ({
  storeUuid: 's',
  branchUuid: 'b',
  items: [{ variantUuid: 'v', quantity: 1 }],
  ...overrides,
});

/** Los métodos privados que dependen del catálogo se sustituyen por lo mínimo. */
interface CheckoutInternals {
  loadContext: jest.Mock;
  priceLines: jest.Mock;
  resolvePayments: jest.Mock;
  writeLines: jest.Mock;
  writeDiscount: jest.Mock;
  writePayments: jest.Mock;
}

describe('CheckoutService', () => {
  let service: CheckoutService;
  let next: jest.Mock;
  let resolveIssuer: jest.Mock;
  let managerQuery: jest.Mock;
  let managerSave: jest.Mock;
  let managerFindOne: jest.Mock;
  let managerUpdate: jest.Mock;
  let customerRow: { tax_id: string | null; name: string | null } | null;
  let isSameDay: boolean;
  let reverseSaleEntry: jest.Mock;

  beforeEach(async () => {
    next = jest.fn((_m, _s, _b, type: DocumentType, prefix: string) =>
      Promise.resolve(
        `${prefix}${type === DocumentType.INVOICE ? '000001' : '000123'}`,
      ),
    );
    resolveIssuer = jest.fn().mockResolvedValue(AVAILABLE_ISSUER);
    customerRow = null;
    isSameDay = true;
    reverseSaleEntry = jest.fn().mockResolvedValue(undefined);

    managerQuery = jest.fn((sql: string) => {
      if (sql.includes('SELECT id FROM customers')) {
        return Promise.resolve([{ id: '9' }]);
      }
      if (sql.includes('FROM customers WHERE id')) {
        return Promise.resolve(customerRow ? [customerRow] : []);
      }
      if (sql.includes('is_same_day')) {
        return Promise.resolve([{ is_same_day: isSameDay }]);
      }
      if (sql.includes('sale_payments')) {
        return Promise.resolve([{ total: '0' }]);
      }
      return Promise.resolve([]);
    });
    managerSave = jest.fn((entity: unknown) => Promise.resolve(entity));
    managerFindOne = jest.fn();
    managerUpdate = jest.fn().mockResolvedValue(undefined);
    const manager = {
      query: managerQuery,
      create: (_entity: unknown, data: object) => ({ ...data }),
      save: managerSave,
      findOne: managerFindOne,
      update: managerUpdate,
    };

    const module = await Test.createTestingModule({
      providers: [
        CheckoutService,
        {
          provide: getDataSourceToken(),
          useValue: {
            transaction: (cb: (m: unknown) => unknown) => cb(manager),
          },
        },
        { provide: DocumentSequencesService, useValue: { next } },
        {
          provide: InventoryPostingService,
          useValue: { postSaleReturn: jest.fn() },
        },
        { provide: CustomerCreditService, useValue: {} },
        {
          provide: CashSessionsService,
          useValue: {
            requireOpenSession: jest
              .fn()
              .mockResolvedValue({ id: 3, uuid: 'session-uuid' }),
          },
        },
        { provide: PostingService, useValue: { reverseSaleEntry } },
        { provide: InvoiceIssuerService, useValue: { resolve: resolveIssuer } },
      ],
    }).compile();
    service = module.get(CheckoutService);

    const internals = service as unknown as CheckoutInternals;
    internals.loadContext = jest.fn().mockResolvedValue({
      storeId: 5,
      branchId: 7,
      currencyCode: 'NIO',
      taxEnabled: true,
      allowNegativeStock: false,
      allowCreditSales: true,
      defaultCreditLimit: 0,
    });
    internals.priceLines = jest.fn().mockResolvedValue([
      {
        variant: { id: 1 },
        quantity: 1,
        unitPrice: 100,
        discountAmount: 0,
        subtotal: 100,
        taxAmount: 15,
        total: 115,
        taxes: [],
      },
    ]);
    internals.resolvePayments = jest
      .fn()
      .mockResolvedValue([
        { id: 1, type: PaymentMethodType.CASH, amount: 115 },
      ]);
    internals.writeLines = jest.fn().mockResolvedValue(undefined);
    internals.writeDiscount = jest.fn().mockResolvedValue(undefined);
    internals.writePayments = jest.fn().mockResolvedValue(undefined);
  });

  const savedSale = (): Partial<Sale> =>
    (managerSave.mock.calls as unknown[][])[0][0] as Partial<Sale>;

  describe('createSale', () => {
    it('ticket: consume RECEIPT con V- y no copia serie', async () => {
      const receipt = await service.createSale(SCOPE, 1, 1, saleInput());

      expect(next).toHaveBeenCalledWith(
        expect.anything(),
        5,
        7,
        DocumentType.RECEIPT,
        'V-',
      );
      expect(resolveIssuer).not.toHaveBeenCalled();
      expect(savedSale().documentType).toBe(DocumentType.RECEIPT);
      expect(savedSale().invoiceSeries).toBeNull();
      expect(receipt.documentType).toBe(DocumentType.RECEIPT);
      expect(receipt.saleNumber).toBe('V-000123');
    });

    it('factura: consume INVOICE con la serie y copia la autorización', async () => {
      const receipt = await service.createSale(
        SCOPE,
        1,
        1,
        saleInput({ issueInvoice: true }),
      );

      expect((resolveIssuer.mock.calls as unknown[][])[0][3]).toEqual({
        lock: true,
      });
      expect(next).toHaveBeenCalledWith(
        expect.anything(),
        5,
        7,
        DocumentType.INVOICE,
        'A-',
      );
      expect(savedSale()).toMatchObject({
        documentType: DocumentType.INVOICE,
        invoiceSeries: 'A',
        dgiAuthorizationNumber: 'AUT-1',
        dgiAuthorizationDate: '2026-01-15',
      });
      expect(receipt.documentType).toBe(DocumentType.INVOICE);
      expect(receipt.saleNumber).toBe('A-000001');
    });

    it('factura no disponible: rechaza con el motivo y no reserva número', async () => {
      resolveIssuer.mockResolvedValue({
        ...AVAILABLE_ISSUER,
        isAvailable: false,
        unavailableReason: INVOICE_ERROR_NO_SERIES,
        series: null,
      });
      await expect(
        service.createSale(SCOPE, 1, 1, saleInput({ issueInvoice: true })),
      ).rejects.toThrow(new BadRequestException(INVOICE_ERROR_NO_SERIES));
      expect(next).not.toHaveBeenCalled();
      expect(managerSave).not.toHaveBeenCalled();
    });

    describe('copia fiscal del cliente', () => {
      it('normaliza el RUC tecleado y recorta el nombre', async () => {
        await service.createSale(
          SCOPE,
          1,
          1,
          saleInput({
            customerTaxId: ' j031-0000000002 ',
            customerName: '  Ana Pérez  ',
          }),
        );
        expect(savedSale()).toMatchObject({
          customerTaxId: CUSTOMER_RUC,
          customerName: 'Ana Pérez',
        });
      });

      it('RUC tecleado inválido da E5', async () => {
        await expect(
          service.createSale(
            SCOPE,
            1,
            1,
            saleInput({ customerTaxId: '123', customerName: 'Ana' }),
          ),
        ).rejects.toThrow(new BadRequestException(RUC_FORMAT_MESSAGE));
      });

      it('RUC sin nombre da E6', async () => {
        await expect(
          service.createSale(
            SCOPE,
            1,
            1,
            saleInput({ customerTaxId: CUSTOMER_RUC }),
          ),
        ).rejects.toThrow(
          'Para registrar el RUC del cliente hace falta su nombre o razón social.',
        );
        expect(managerSave).not.toHaveBeenCalled();
      });

      it('lo tecleado pisa la ficha del cliente registrado', async () => {
        customerRow = { tax_id: 'J0310000000009', name: 'Nombre de ficha' };
        await service.createSale(
          SCOPE,
          1,
          1,
          saleInput({
            customerUuid: 'c',
            customerTaxId: CUSTOMER_RUC,
            customerName: 'Tecleado',
          }),
        );
        expect(savedSale()).toMatchObject({
          customerTaxId: CUSTOMER_RUC,
          customerName: 'Tecleado',
        });
      });

      it('sin datos tecleados copia nombre y RUC válido de la ficha', async () => {
        customerRow = { tax_id: 'j031-0000000009', name: 'Ferretería Sol' };
        await service.createSale(SCOPE, 1, 1, saleInput({ customerUuid: 'c' }));
        expect(savedSale()).toMatchObject({
          customerTaxId: 'J0310000000009',
          customerName: 'Ferretería Sol',
        });
      });

      it('un RUC legado inválido de la ficha no se copia', async () => {
        customerRow = { tax_id: '12-34', name: 'Ana López' };
        await service.createSale(SCOPE, 1, 1, saleInput({ customerUuid: 'c' }));
        expect(savedSale().customerTaxId).toBeUndefined();
        expect(savedSale().customerName).toBe('Ana López');
      });

      it('sin cliente ni datos, ambos quedan sin valor', async () => {
        const receipt = await service.createSale(SCOPE, 1, 1, saleInput());
        expect(receipt.customerName).toBeNull();
        expect(receipt.customerTaxId).toBeNull();
      });
    });
  });

  describe('parkSale', () => {
    it('ignora issueInvoice y los datos fiscales: DRAFT, PAUSA- y RECEIPT', async () => {
      const receipt = await service.parkSale(
        SCOPE,
        1,
        1,
        saleInput({
          issueInvoice: true,
          customerTaxId: CUSTOMER_RUC,
          customerName: 'Ana',
        }),
      );
      expect(next).not.toHaveBeenCalled();
      expect(resolveIssuer).not.toHaveBeenCalled();
      expect(receipt.status).toBe(SaleStatus.DRAFT);
      expect(receipt.documentType).toBe(DocumentType.RECEIPT);
      expect(receipt.saleNumber).toMatch(/^PAUSA-/);
      expect(receipt.customerTaxId).toBeNull();
    });
  });

  describe('cancelSale', () => {
    const cancelInput = {
      storeUuid: 's',
      uuid: 'sale-uuid',
      reason: 'Error de cobro',
    };

    const mockSale = (documentType: DocumentType) => {
      managerFindOne.mockImplementation((entity: unknown) =>
        Promise.resolve(
          entity === Sale
            ? {
                id: 10,
                uuid: 'sale-uuid',
                storeId: 5,
                storeBranchId: 7,
                saleNumber: 'X-000001',
                documentType,
                status: SaleStatus.COMPLETED,
                cashSessionId: 3,
                creditAmount: 0,
                items: [],
              }
            : { id: 3, status: CashSessionStatus.OPEN },
        ),
      );
    };

    it('factura del mismo día: anula y conserva el número', async () => {
      mockSale(DocumentType.INVOICE);
      await service.cancelSale(SCOPE, 1, cancelInput);
      expect(managerUpdate).toHaveBeenCalledWith(
        Sale,
        10,
        expect.objectContaining({ status: SaleStatus.CANCELLED }),
      );
      expect(
        (managerUpdate.mock.calls as unknown[][])[0][2],
      ).not.toHaveProperty('saleNumber');
    });

    it('factura de otro día con el turno abierto: E7 y no revierte nada', async () => {
      mockSale(DocumentType.INVOICE);
      isSameDay = false;
      await expect(service.cancelSale(SCOPE, 1, cancelInput)).rejects.toThrow(
        'Una factura de otro día no se anula: registrá una devolución, que emite la nota de crédito.',
      );
      expect(reverseSaleEntry).not.toHaveBeenCalled();
      expect(managerUpdate).not.toHaveBeenCalled();
    });

    it('regresión: un ticket de otro día con el turno abierto se anula como siempre', async () => {
      mockSale(DocumentType.RECEIPT);
      isSameDay = false;
      await service.cancelSale(SCOPE, 1, cancelInput);
      expect(managerUpdate).toHaveBeenCalledWith(
        Sale,
        10,
        expect.objectContaining({ status: SaleStatus.CANCELLED }),
      );
    });
  });
});
