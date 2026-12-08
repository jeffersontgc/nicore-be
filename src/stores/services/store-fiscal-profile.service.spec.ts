import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { AuditWriterService } from '../../audit/services/audit-writer.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import {
  FiscalRegime,
  TaxpayerPersonType,
  TaxpayerSize,
} from '../../utils/enums';
import { UpdateStoreFiscalProfileInput } from '../dto/update-store-fiscal-profile.input';
import { FISCAL_INCOHERENCE_MESSAGES } from '../fiscal/fiscal-profile.rules';
import { StoreFiscalProfileService } from './store-fiscal-profile.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));

const STORE_UUID = '11111111-1111-4111-8111-111111111111';
const SCOPE = new TenantScope(1, 1, [5], 5);

const buildStore = (overrides: Record<string, unknown> = {}) => ({
  id: 5,
  uuid: STORE_UUID,
  name: 'Pulpería Doña Ana',
  timezone: 'America/Managua',
  fiscalRegime: null,
  taxpayerPersonType: null,
  taxpayerSize: TaxpayerSize.RESTO,
  isWithholdingAgent: false,
  municipality: null,
  operationsStartedOn: null,
  ...overrides,
});

const input = (
  overrides: Partial<UpdateStoreFiscalProfileInput> = {},
): UpdateStoreFiscalProfileInput => ({ storeUuid: STORE_UUID, ...overrides });

describe('StoreFiscalProfileService', () => {
  let service: StoreFiscalProfileService;
  let storeToUpdate: ReturnType<typeof buildStore> | null;
  let taxEnabled: boolean | undefined;
  let save: jest.Mock;
  let findOne: jest.Mock;
  let record: jest.Mock;
  let rootQuery: jest.Mock;

  beforeEach(async () => {
    storeToUpdate = buildStore();
    taxEnabled = false;
    save = jest.fn((entity: unknown) => Promise.resolve(entity));
    findOne = jest.fn(() => Promise.resolve(storeToUpdate));
    record = jest.fn().mockResolvedValue(undefined);
    rootQuery = jest.fn();

    const manager = {
      getRepository: () => ({ findOne, save }),
      query: jest.fn(() =>
        Promise.resolve(
          taxEnabled === undefined ? [] : [{ tax_enabled: taxEnabled }],
        ),
      ),
    };
    const dataSource = {
      query: rootQuery,
      transaction: (callback: (m: unknown) => unknown) => callback(manager),
    };

    const module = await Test.createTestingModule({
      providers: [
        StoreFiscalProfileService,
        { provide: getDataSourceToken(), useValue: dataSource },
        { provide: AuditWriterService, useValue: { record } },
      ],
    }).compile();
    service = module.get(StoreFiscalProfileService);
  });

  describe('update', () => {
    it('sin cambios responde "Sin cambios." y no guarda ni audita', async () => {
      const result = await service.update(input(), SCOPE, 9);
      expect(result.message).toBe('Sin cambios.');
      expect(save).not.toHaveBeenCalled();
      expect(record).not.toHaveBeenCalled();
    });

    it('regresión: cambiar solo el municipio conserva el régimen vigente de la fila bloqueada', async () => {
      // La fila releída dentro de la transacción ya trae el GENERAL que puso
      // Nicore; guardarla no debe volver a dejarlo sin declarar.
      storeToUpdate = buildStore({ fiscalRegime: FiscalRegime.GENERAL });
      await service.update(input({ municipality: 'Managua' }), SCOPE, 9);
      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({
          fiscalRegime: FiscalRegime.GENERAL,
          municipality: 'Managua',
        }),
      );
    });

    it('sin fila de store_settings se asume IVA apagado: cuota fija guarda sin error R3', async () => {
      taxEnabled = undefined;
      const result = await service.update(
        input({
          fiscalRegime: FiscalRegime.CUOTA_FIJA,
          personType: TaxpayerPersonType.NATURAL,
        }),
        SCOPE,
        9,
      );
      expect(result.message).toBe('Perfil fiscal guardado: 2 cambios.');
      expect(save).toHaveBeenCalledTimes(1);
    });

    it('cuota fija con IVA encendido (valor vigente) lanza R3 y no guarda', async () => {
      taxEnabled = true;
      await expect(
        service.update(
          input({
            fiscalRegime: FiscalRegime.CUOTA_FIJA,
            personType: TaxpayerPersonType.NATURAL,
          }),
          SCOPE,
          9,
        ),
      ).rejects.toThrow(FISCAL_INCOHERENCE_MESSAGES.R3);
      expect(save).not.toHaveBeenCalled();
    });

    it('evalúa la coherencia sobre el estado final aunque solo cambie otro campo', async () => {
      storeToUpdate = buildStore({
        fiscalRegime: FiscalRegime.CUOTA_FIJA,
        taxpayerPersonType: TaxpayerPersonType.NATURAL,
      });
      taxEnabled = true;
      await expect(
        service.update(input({ municipality: 'Managua' }), SCOPE, 9),
      ).rejects.toThrow(FISCAL_INCOHERENCE_MESSAGES.R3);
    });

    it('cuota fija + natural + resto + no retenedor guarda y audita los cambios', async () => {
      const result = await service.update(
        input({
          fiscalRegime: FiscalRegime.CUOTA_FIJA,
          personType: TaxpayerPersonType.NATURAL,
          taxpayerSize: TaxpayerSize.RESTO,
          isWithholdingAgent: false,
        }),
        SCOPE,
        9,
      );
      expect(result.message).toBe('Perfil fiscal guardado: 2 cambios.');
      expect(save).toHaveBeenCalledTimes(1);
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          entityType: 'stores',
          description: 'Cambió el perfil fiscal de Pulpería Doña Ana',
          changes: [
            {
              fieldName: 'fiscalRegime',
              oldValue: '—',
              newValue: 'CUOTA_FIJA',
            },
            { fieldName: 'personType', oldValue: '—', newValue: 'NATURAL' },
          ],
        }),
        expect.anything(),
      );
    });

    it('cuota fija con jurídica lanza R1', async () => {
      await expect(
        service.update(
          input({
            fiscalRegime: FiscalRegime.CUOTA_FIJA,
            personType: TaxpayerPersonType.JURIDICA,
          }),
          SCOPE,
          9,
        ),
      ).rejects.toThrow(FISCAL_INCOHERENCE_MESSAGES.R1);
    });

    it('null en operationsStartedOn borra la fecha', async () => {
      storeToUpdate = buildStore({ operationsStartedOn: '2024-01-10' });
      const result = await service.update(
        input({ operationsStartedOn: null }),
        SCOPE,
        9,
      );
      expect(result.message).toBe('Perfil fiscal guardado: 1 cambio.');
      expect(storeToUpdate.operationsStartedOn).toBeNull();
    });

    it('fecha futura lanza error', async () => {
      await expect(
        service.update(input({ operationsStartedOn: '2999-01-01' }), SCOPE, 9),
      ).rejects.toThrow(
        'La fecha de inicio de operaciones no puede ser futura.',
      );
      expect(save).not.toHaveBeenCalled();
    });

    it('"" en municipality lo borra y recorta los demás', async () => {
      storeToUpdate = buildStore({ municipality: 'León' });
      await service.update(input({ municipality: '  ' }), SCOPE, 9);
      expect(storeToUpdate.municipality).toBeNull();
    });

    it('tienda fuera del scope lanza NotFoundException', async () => {
      storeToUpdate = null;
      await expect(service.update(input(), SCOPE, 9)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('scope con varias tiendas lanza el error de singleStoreId', async () => {
      await expect(
        service.update(input(), new TenantScope(1, 1, [5, 6]), 9),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('view', () => {
    const row = (overrides: Record<string, unknown> = {}) => ({
      uuid: STORE_UUID,
      legal_name: null,
      tax_id: null,
      fiscal_regime: null,
      taxpayer_person_type: null,
      taxpayer_size: 'RESTO',
      is_withholding_agent: false,
      municipality: null,
      operations_started_on: null,
      tax_enabled: false,
      timezone: 'America/Managua',
      ...overrides,
    });

    it('perfil migrado sin declarar: incompleto y sin tasa de PMD', async () => {
      rootQuery.mockResolvedValue([row()]);
      const view = await service.view(SCOPE, STORE_UUID);
      expect(view.isComplete).toBe(false);
      expect(view.pmdRate).toBeNull();
      expect(view.isPmdExempt).toBe(false);
      expect(view.isTaxIdValid).toBe(false);
    });

    it('perfil general completo con RUC válido', async () => {
      rootQuery.mockResolvedValue([
        row({
          tax_id: 'J0310000000000',
          fiscal_regime: 'GENERAL',
          taxpayer_person_type: 'JURIDICA',
          taxpayer_size: 'PRINCIPAL',
        }),
      ]);
      const view = await service.view(SCOPE, STORE_UUID);
      expect(view.isComplete).toBe(true);
      expect(view.pmdRate).toBe(0.02);
    });

    it('tienda inexistente lanza NotFoundException', async () => {
      rootQuery.mockResolvedValue([]);
      await expect(service.view(SCOPE, STORE_UUID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
