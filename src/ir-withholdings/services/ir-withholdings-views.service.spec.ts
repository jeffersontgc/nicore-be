import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { StoreFiscalProfileService } from '../../stores/services/store-fiscal-profile.service';
import {
  FiscalRegime,
  IrWithholdingDisabledReason,
  IrWithholdingSourceType,
  IrWithholdingSuggestion,
} from '../../utils/enums';
import { IrWithholdingsViewsService } from './ir-withholdings-views.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));

const SCOPE = new TenantScope(1, 1, [5], 5);
const STORE_UUID = '00000000-0000-4000-8000-000000000005';

type Row = Record<string, string | boolean | null>;

const reportRow = (overrides: Row = {}): Row => ({
  uuid: 'ret-1',
  number: 'RET-000001',
  party_name: 'Distribuidora S.A.',
  party_tax_id: 'J0310000000001',
  code: '22',
  concept: 'Compra de bienes y servicios en general',
  rate: '0.0200',
  source_type: 'PURCHASE',
  document_number: 'FC-000001',
  movement: 'WITHHELD',
  movement_date: '2027-01-10',
  base_amount: '10000.00',
  amount: '200.00',
  ...overrides,
});

describe('IrWithholdingsViewsService', () => {
  let service: IrWithholdingsViewsService;
  let query: jest.Mock;
  let profile: {
    isWithholdingAgent: boolean;
    fiscalRegime: FiscalRegime | null;
    isTaxIdValid: boolean;
  };
  let supplierRow: Row | null;
  let documentRow: Row | null;

  beforeEach(async () => {
    profile = {
      isWithholdingAgent: true,
      fiscalRegime: FiscalRegime.GENERAL,
      isTaxIdValid: true,
    };
    supplierRow = {
      regime: null,
      is_exempt: false,
      default_code: null,
      name: 'Distribuidora S.A.',
      tax_id: 'J0310000000001',
    };
    documentRow = null;
    query = jest.fn((sql: string) => {
      if (sql.includes('FROM suppliers sup')) {
        return Promise.resolve(supplierRow ? [supplierRow] : []);
      }
      if (sql.includes('SELECT d.id::text')) {
        return Promise.resolve(documentRow ? [documentRow] : []);
      }
      return Promise.resolve([]);
    });

    const module = await Test.createTestingModule({
      providers: [
        IrWithholdingsViewsService,
        { provide: getDataSourceToken(), useValue: { query } },
        {
          provide: StoreFiscalProfileService,
          useValue: { findByStoreId: jest.fn(() => Promise.resolve(profile)) },
        },
      ],
    }).compile();
    service = module.get(IrWithholdingsViewsService);
  });

  describe('settings', () => {
    it('devuelve el catálogo completo en orden de código y marca la tienda habilitada', async () => {
      const settings = await service.settings(SCOPE);
      expect(settings.isEnabled).toBe(true);
      expect(settings.disabledReason).toBeNull();
      expect(settings.catalogVersion).toBe('DMI-2019-03');
      expect(settings.defaultCode).toBe('22');
      expect(settings.codes.map((code) => code.code)).toEqual([
        '21',
        '22',
        '23',
        '24',
        '25',
        '26',
        '27',
      ]);
      expect(settings.codes.find((code) => code.code === '22')).toEqual(
        expect.objectContaining({ rate: 0.02, minimumBase: 1000 }),
      );
      expect(settings.codes.find((code) => code.code === '21')).toEqual(
        expect.objectContaining({ canWithhold: false, canReceive: true }),
      );
      expect(settings.canRegisterReceived).toBe(true);
    });

    it('cuota fija: no habilitada por régimen y no registra retenciones recibidas', async () => {
      profile.fiscalRegime = FiscalRegime.CUOTA_FIJA;
      const settings = await service.settings(SCOPE);
      expect(settings.isEnabled).toBe(false);
      expect(settings.disabledReason).toBe(
        IrWithholdingDisabledReason.NOT_GENERAL_REGIME,
      );
      expect(settings.canRegisterReceived).toBe(false);
    });
  });

  describe('proposal', () => {
    const args = (overrides: Record<string, unknown> = {}) => ({
      storeUuid: STORE_UUID,
      sourceType: IrWithholdingSourceType.PURCHASE,
      ...overrides,
    });

    it('documento nuevo: calcula sobre el subtotal sin IVA que manda la UI', async () => {
      const proposal = await service.proposal(
        SCOPE,
        args({ supplierUuid: 'sup', documentSubtotal: 10000 }),
      );
      expect(proposal).toEqual(
        expect.objectContaining({
          suggestion: IrWithholdingSuggestion.APPLY,
          code: '22',
          rate: 0.02,
          documentSubtotal: 10000,
          baseAmount: 10000,
          amount: 200,
          partyName: 'Distribuidora S.A.',
          partyTaxId: 'J0310000000001',
        }),
      );
    });

    it('proveedor sin RUC ni cédula: MISSING_PARTY_ID y sin monto', async () => {
      supplierRow = { ...supplierRow!, tax_id: null };
      const proposal = await service.proposal(
        SCOPE,
        args({ supplierUuid: 'sup', documentSubtotal: 10000 }),
      );
      expect(proposal.suggestion).toBe(
        IrWithholdingSuggestion.MISSING_PARTY_ID,
      );
      expect(proposal.amount).toBe(0);
      expect(proposal.partyTaxId).toBeNull();
    });

    it('gasto nuevo sin proveedor: usa el RUC y el nombre tecleados', async () => {
      const proposal = await service.proposal(
        SCOPE,
        args({
          sourceType: IrWithholdingSourceType.EXPENSE,
          vendorTaxId: 'J0310000000001',
          vendorName: 'Disnorte',
          documentSubtotal: 5000,
        }),
      );
      expect(proposal.partyName).toBe('Disnorte');
      expect(proposal.amount).toBe(100);
    });

    it('documento existente: ignora el subtotal de la petición y usa el del documento', async () => {
      documentRow = {
        id: '40',
        uuid: 'purchase-uuid',
        store_id: '5',
        branch_id: '7',
        number: 'FC-000001',
        supplier_document_number: null,
        status: 'CREDIT',
        subtotal: '4000.00',
        total: '4600.00',
        paid_total: '0',
        withheld_amount: '0',
        supplier_id: '3',
        supplier_regime: null,
        is_supplier_exempt: false,
        supplier_default_code: null,
        party_name: 'Distribuidora S.A.',
        party_tax_id: 'J0310000000001',
      };
      const proposal = await service.proposal(
        SCOPE,
        args({ documentUuid: 'purchase-uuid', documentSubtotal: 999999 }),
      );
      expect(proposal.documentSubtotal).toBe(4000);
      expect(proposal.amount).toBe(80);
    });

    it('documento ajeno o inexistente: 404', async () => {
      await expect(
        service.proposal(SCOPE, args({ documentUuid: 'otro' })),
      ).rejects.toThrow(NotFoundException);
    });

    it('sin documento ni subtotal: 400', async () => {
      await expect(service.proposal(SCOPE, args())).rejects.toThrow(
        BadRequestException,
      );
    });

    it('tienda no habilitada: 400 con el motivo', async () => {
      profile.isWithholdingAgent = false;
      await expect(
        service.proposal(SCOPE, args({ documentSubtotal: 5000 })),
      ).rejects.toThrow(
        'Tu tienda no está habilitada para retener: no está marcada como agente retenedor.',
      );
    });

    it('código con canWithhold = false: 400', async () => {
      await expect(
        service.proposal(SCOPE, args({ documentSubtotal: 5000, code: '21' })),
      ).rejects.toThrow(
        'El código 21 no es de retenciones que hace la tienda.',
      );
    });

    it('base mayor que el subtotal: 400', async () => {
      await expect(
        service.proposal(
          SCOPE,
          args({ documentSubtotal: 5000, baseAmount: 5000.01 }),
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('reporte mensual', () => {
    it('el vencimiento es el día 5 del mes siguiente: diciembre de 2026 → 2027-01-05', async () => {
      const report = await service.madeReport(SCOPE, 2026, 12);
      expect(report.dueDate).toBe('2027-01-05');
      expect(report.periodStart).toBe('2026-12-01');
      expect(report.periodEnd).toBe('2026-12-31');
    });

    it('consulta el rango del mes por withheld_on y voided_on', async () => {
      await service.madeReport(SCOPE, 2026, 2);
      const [sql, params] = query.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('w.withheld_on BETWEEN');
      expect(sql).toContain('w.voided_on BETWEEN');
      expect(params).toEqual([5, '2026-02-01', '2026-02-28']);
    });

    it('totales por código: count, base y monto netos', async () => {
      query.mockResolvedValueOnce([
        reportRow({ uuid: 'a', number: 'RET-000001' }),
        reportRow({
          uuid: 'b',
          number: 'RET-000002',
          base_amount: '3000.00',
          amount: '60.00',
        }),
        reportRow({
          uuid: 'c',
          number: 'RET-000003',
          code: '27',
          concept: 'Servicios profesionales o técnicos de personas naturales',
          rate: '0.1000',
          base_amount: '500.00',
          amount: '50.00',
        }),
      ]);
      const report = await service.madeReport(SCOPE, 2027, 1);

      expect(report.byCode).toEqual([
        expect.objectContaining({
          code: '22',
          count: 2,
          baseAmount: 13000,
          amount: 260,
        }),
        expect.objectContaining({
          code: '27',
          count: 1,
          baseAmount: 500,
          amount: 50,
        }),
      ]);
      expect(report.totalBase).toBe(13500);
      expect(report.totalAmount).toBe(310);
    });

    it('creada y anulada en el mismo mes: dos filas y neto 0', async () => {
      query.mockResolvedValueOnce([
        reportRow(),
        reportRow({
          movement: 'VOIDED',
          base_amount: '-10000.00',
          amount: '-200.00',
          movement_date: '2027-01-20',
        }),
      ]);
      const report = await service.madeReport(SCOPE, 2027, 1);
      expect(report.rows).toHaveLength(2);
      expect(report.rows[1]).toEqual(
        expect.objectContaining({ movement: 'VOIDED', amount: -200 }),
      );
      expect(report.byCode[0]).toEqual(
        expect.objectContaining({ count: 1, amount: 0, baseAmount: 0 }),
      );
      expect(report.totalAmount).toBe(0);
    });

    it('creada en enero y anulada en febrero: enero suma, febrero resta y enero no cambia', async () => {
      // La consulta de enero solo ve el movimiento WITHHELD…
      query.mockResolvedValueOnce([reportRow()]);
      const january = await service.madeReport(SCOPE, 2027, 1);
      // …y la de febrero solo el VOIDED, porque filtra por voided_on.
      query.mockResolvedValueOnce([
        reportRow({
          movement: 'VOIDED',
          base_amount: '-10000.00',
          amount: '-200.00',
          movement_date: '2027-02-03',
        }),
      ]);
      const february = await service.madeReport(SCOPE, 2027, 2);

      expect(january.totalAmount).toBe(200);
      expect(february.totalAmount).toBe(-200);
      expect(february.byCode[0].count).toBe(0);
    });

    it('avisa si la tienda hoy no puede retener, pero devuelve el reporte', async () => {
      profile.isWithholdingAgent = false;
      query.mockResolvedValueOnce([reportRow()]);
      const report = await service.madeReport(SCOPE, 2027, 1);
      expect(report.isEnabled).toBe(false);
      expect(report.rows).toHaveLength(1);
    });
  });

  describe('constancia', () => {
    it('una retención ajena o inexistente: 404', async () => {
      await expect(service.certificate(SCOPE, 'x')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('trae los 6 campos del art. 57, el emisor y la reemisión', async () => {
      query.mockResolvedValueOnce([
        {
          uuid: 'ret-2',
          number: 'RET-000002',
          status: 'ACTIVE',
          withheld_on: '2026-12-20',
          party_name: 'Distribuidora S.A.',
          party_tax_id: 'J0310000000001',
          code: '22',
          concept: 'Compra de bienes y servicios en general',
          base_amount: '7500.00',
          amount: '150.00',
          rate: '0.0200',
          source_type: 'PURCHASE',
          voided_on: null,
          void_reason: null,
          document_number: 'FC-000001',
          supplier_document_number: 'FAC-1',
          replaces_number: 'RET-000001',
          trade_name: 'Mi Tienda',
          legal_name: 'Mi Tienda S.A.',
          tax_id: 'J0310000000099',
          address: 'Managua',
        },
      ]);
      const certificate = await service.certificate(SCOPE, 'ret-2');
      expect(certificate).toEqual(
        expect.objectContaining({
          number: 'RET-000002',
          baseAmount: 7500,
          amount: 150,
          rate: 0.02,
          partyTaxId: 'J0310000000001',
          replacesNumber: 'RET-000001',
          documentNumber: 'FC-000001',
          supplierDocumentNumber: 'FAC-1',
        }),
      );
      expect(certificate.issuer).toEqual({
        legalName: 'Mi Tienda S.A.',
        tradeName: 'Mi Tienda',
        taxId: 'J0310000000099',
        address: 'Managua',
      });
    });
  });
});
