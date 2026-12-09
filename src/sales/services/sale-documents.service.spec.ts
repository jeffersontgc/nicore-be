import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import {
  DocumentType,
  FiscalRegime,
  SaleStatus,
  TaxClassification,
} from '../../utils/enums';
import { InvoiceIssuerService } from './invoice-issuer.service';
import { SaleDocumentsService } from './sale-documents.service';

const SCOPE = new TenantScope(1, 1, [5], 5);

const buildHeader = (overrides: Record<string, unknown> = {}) => ({
  id: '10',
  uuid: 'sale-uuid',
  document_type: DocumentType.INVOICE,
  sale_number: 'A-000001',
  invoice_series: 'A',
  status: SaleStatus.COMPLETED,
  cancellation_reason: null,
  issued_at: new Date('2026-12-08T15:00:00Z'),
  credit_amount: '0.00',
  currency_code: 'NIO',
  trade_name: 'Doña Ana',
  legal_name: 'Doña Ana S.A.',
  tax_id: 'J0310000000001',
  address: 'Managua',
  phone: '8888',
  branch_name: 'Central',
  fiscal_regime: FiscalRegime.GENERAL,
  customer_name: 'Cliente',
  customer_tax_id: 'J0310000000002',
  seller_name: 'Ana',
  subtotal: '150.00',
  discount_total: '0.00',
  tax_total: '15.00',
  total: '165.00',
  paid_total: '165.00',
  change_total: '0.00',
  dgi_authorization_number: 'AUT-COPIA',
  dgi_authorization_date: '2026-01-15',
  notes: null,
  ...overrides,
});

const LINES = [
  {
    product_name: 'Gaseosa',
    sku: 'G1',
    quantity: '1',
    unit_price: '100',
    discount_amount: '0',
    subtotal: '100.00',
    tax_amount: '15.00',
    total: '115.00',
    tax_classification: TaxClassification.GRAVADO,
  },
  {
    product_name: 'Arroz',
    sku: null,
    quantity: '1',
    unit_price: '50',
    discount_amount: '0',
    subtotal: '50.00',
    tax_amount: '0',
    total: '50.00',
    tax_classification: TaxClassification.EXENTO,
  },
];
const TAXES = [
  { tax_name: 'IVA', tax_rate: '0.1500', base: '100.00', amount: '15.00' },
];

describe('SaleDocumentsService', () => {
  let service: SaleDocumentsService;
  let query: jest.Mock;
  let resolveIssuer: jest.Mock;

  /** Las cuatro consultas salen en orden: encabezado, líneas, impuestos, pagos. */
  const mockQueries = (
    header: Record<string, unknown> | null,
    lines = LINES,
    taxes = TAXES,
  ) => {
    query
      .mockResolvedValueOnce(header ? [header] : [])
      .mockResolvedValueOnce(lines)
      .mockResolvedValueOnce(taxes)
      .mockResolvedValueOnce([
        { method_name: 'Efectivo', amount: '165.00', reference: null },
      ]);
  };

  beforeEach(async () => {
    query = jest.fn();
    resolveIssuer = jest.fn();
    const module = await Test.createTestingModule({
      providers: [
        SaleDocumentsService,
        {
          provide: getDataSourceToken(),
          useValue: { query, manager: { tag: 'manager' } },
        },
        { provide: InvoiceIssuerService, useValue: { resolve: resolveIssuer } },
      ],
    }).compile();
    service = module.get(SaleDocumentsService);
  });

  it('separa gravado y exento y agrupa el impuesto por tasa', async () => {
    mockQueries(buildHeader());
    const doc = await service.find(SCOPE, 'sale-uuid');

    expect(doc.taxableBase).toBe(100);
    expect(doc.exemptBase).toBe(50);
    expect(doc.taxableBase + doc.exemptBase).toBe(doc.subtotal);
    expect(doc.taxes).toEqual([
      { name: 'IVA', rate: 0.15, base: 100, amount: 15 },
    ]);
    expect(doc.lines.map((l) => l.isTaxed)).toEqual([true, false]);
    expect(doc.lines.map((l) => l.taxClassification)).toEqual([
      TaxClassification.GRAVADO,
      TaxClassification.EXENTO,
    ]);
    expect(doc.zeroRatedBase).toBe(0);
    expect(doc.exoneratedBase).toBe(0);
    expect(doc.payments).toEqual([
      { methodName: 'Efectivo', amount: 165, reference: null },
    ]);
    expect(query).toHaveBeenCalledTimes(4);
  });

  it('separa las cuatro bases por clasificación y suman el subtotal', async () => {
    const line = (classification: TaxClassification, subtotal: string) => ({
      ...LINES[1],
      subtotal,
      tax_classification: classification,
    });
    mockQueries(
      buildHeader({ subtotal: '100.00' }),
      [
        line(TaxClassification.GRAVADO, '40.00'),
        line(TaxClassification.EXPORTACION, '30.00'),
        line(TaxClassification.EXENTO, '20.00'),
        line(TaxClassification.EXONERADO, '10.00'),
      ],
      [],
    );
    const doc = await service.find(SCOPE, 'u');
    expect(doc.taxableBase).toBe(40);
    expect(doc.zeroRatedBase).toBe(30);
    expect(doc.exemptBase).toBe(20);
    expect(doc.exoneratedBase).toBe(10);
    expect(
      doc.taxableBase + doc.zeroRatedBase + doc.exemptBase + doc.exoneratedBase,
    ).toBe(doc.subtotal);
  });

  it('regresión gap 7: una línea con impuesto de tasa 0 (EXENTO) no suma en la base gravada', async () => {
    mockQueries(
      buildHeader({ subtotal: '50.00', tax_total: '0' }),
      [{ ...LINES[1], tax_classification: TaxClassification.EXENTO }],
      [],
    );
    const doc = await service.find(SCOPE, 'u');
    expect(doc.taxableBase).toBe(0);
    expect(doc.exemptBase).toBe(50);
    expect(doc.taxes).toEqual([]);
  });

  it('pide solo impuestos GRAVADO para taxes[] y clasifica en SQL con precedencia', async () => {
    mockQueries(buildHeader());
    await service.find(SCOPE, 'u');
    const sqls = (query.mock.calls as string[][]).map((c) => c[0]);
    const order = ['GRAVADO', 'EXPORTACION', 'EXONERADO'].map((name) =>
      sqls[1].indexOf(`'${name}'`),
    );
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(sqls[2]).toContain("t.tax_classification = 'GRAVADO'");
  });

  it('devuelve la autorización copiada en la venta', async () => {
    mockQueries(buildHeader());
    const doc = await service.find(SCOPE, 'sale-uuid');
    expect(doc.dgiAuthorizationNumber).toBe('AUT-COPIA');
    expect(doc.dgiAuthorizationDate).toBe('2026-01-15');
  });

  it('contado vs crédito según creditAmount', async () => {
    mockQueries(buildHeader({ credit_amount: '40.00' }));
    expect((await service.find(SCOPE, 'sale-uuid')).isCreditSale).toBe(true);
    mockQueries(buildHeader());
    expect((await service.find(SCOPE, 'sale-uuid')).isCreditSale).toBe(false);
  });

  it('cuota fija sin IVA no muestra desglose; general sí aunque IVA sea 0', async () => {
    mockQueries(
      buildHeader({ fiscal_regime: FiscalRegime.CUOTA_FIJA, tax_total: '0' }),
      [LINES[1]],
      [],
    );
    expect((await service.find(SCOPE, 'u')).showsTaxBreakdown).toBe(false);

    mockQueries(buildHeader({ tax_total: '0' }), [LINES[1]], []);
    expect((await service.find(SCOPE, 'u')).showsTaxBreakdown).toBe(true);
  });

  it('una venta anulada se marca ANULADA con su motivo', async () => {
    mockQueries(
      buildHeader({
        status: SaleStatus.CANCELLED,
        cancellation_reason: 'Error de cobro',
      }),
    );
    const doc = await service.find(SCOPE, 'u');
    expect(doc.isCancelled).toBe(true);
    expect(doc.cancellationReason).toBe('Error de cobro');
  });

  it('una pausada no tiene comprobante', async () => {
    query.mockResolvedValueOnce([buildHeader({ status: SaleStatus.DRAFT })]);
    await expect(service.find(SCOPE, 'u')).rejects.toThrow(
      new BadRequestException('Una venta pausada no tiene comprobante.'),
    );
  });

  it('una venta de otra tienda o inexistente da NotFound', async () => {
    query.mockResolvedValueOnce([]);
    await expect(service.find(SCOPE, 'u')).rejects.toThrow(NotFoundException);
    expect((query.mock.calls as unknown[][])[0][1]).toEqual(['u', 5]);
  });

  describe('posInvoicing', () => {
    it('sucursal ajena da NotFound', async () => {
      query.mockResolvedValueOnce([]);
      await expect(service.findPosInvoicing(SCOPE, 'b')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('traduce el estado del emisor sin bloquear', async () => {
      query.mockResolvedValueOnce([{ id: '7' }]);
      resolveIssuer.mockResolvedValueOnce({
        isAvailable: true,
        unavailableReason: null,
        series: 'A',
        fiscalRegime: FiscalRegime.GENERAL,
        dgiAuthorizationNumber: null,
        dgiAuthorizationDate: null,
      });
      const result = await service.findPosInvoicing(SCOPE, 'b');
      expect(result).toEqual({
        isAvailable: true,
        unavailableReason: null,
        series: 'A',
        fiscalRegime: FiscalRegime.GENERAL,
        hasDgiAuthorization: false,
      });
      expect((resolveIssuer.mock.calls as unknown[][])[0][3]).toEqual({
        lock: false,
      });
    });
  });
});
