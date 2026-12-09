import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import config from '../../config';
import { AuditWriterService } from '../../audit/services/audit-writer.service';
import { RolesService } from '../../roles/services/roles.service';
import { BusinessTypeModule } from '../../subscriptions/entities/business-type-module.entity';
import { Plan } from '../../subscriptions/entities/plan.entity';
import { FiscalRegime, TaxpayerPersonType } from '../../utils/enums';
import { RUC_FORMAT_MESSAGE } from '../../utils/ruc';
import { User } from '../../users/entities/user.entity';
import { BusinessType } from '../entities/business-type.entity';
import { StoreSetting } from '../entities/store-setting.entity';
import { Store } from '../entities/store.entity';
import { CreateStoreInput } from '../dto/create-store.input';
import { PlatformStoresService } from './platform-stores.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('bcrypt', () => ({ hash: () => Promise.resolve('hashed') }));

const STORE_UUID = '11111111-1111-4111-8111-111111111111';

type Repo = {
  findOne: jest.Mock;
  find: jest.Mock;
  save: jest.Mock;
  create: jest.Mock;
};

const buildRepo = (): Repo => ({
  findOne: jest.fn().mockResolvedValue(null),
  find: jest.fn().mockResolvedValue([]),
  save: jest.fn((entity: unknown) =>
    Promise.resolve(
      Array.isArray(entity)
        ? entity
        : { id: 1, uuid: STORE_UUID, name: 'Tienda', ...(entity as object) },
    ),
  ),
  create: jest.fn((entity: object) => ({ ...entity })),
});

describe('PlatformStoresService', () => {
  let service: PlatformStoresService;
  let repos: Map<unknown, Repo>;
  let record: jest.Mock;

  const repo = (entity: unknown): Repo => repos.get(entity) as Repo;

  beforeEach(async () => {
    repos = new Map<unknown, Repo>(
      [Store, StoreSetting, User, BusinessType, Plan, BusinessTypeModule].map(
        (entity) => [entity, buildRepo()],
      ),
    );
    const defaultRepo = buildRepo();
    const manager = {
      getRepository: (entity: unknown) => repos.get(entity) ?? defaultRepo,
    };
    record = jest.fn().mockResolvedValue(undefined);

    const module = await Test.createTestingModule({
      providers: [
        PlatformStoresService,
        {
          provide: getDataSourceToken(),
          useValue: {
            transaction: (callback: (m: unknown) => unknown) =>
              callback(manager),
          },
        },
        {
          provide: RolesService,
          useValue: { findStoreRole: () => Promise.resolve({ id: 1 }) },
        },
        { provide: config.KEY, useValue: { timezone: 'America/Managua' } },
        { provide: AuditWriterService, useValue: { record } },
      ],
    }).compile();
    service = module.get(PlatformStoresService);
  });

  describe('setTaxEnabled', () => {
    const existingStore = (fiscalRegime: FiscalRegime | null) => ({
      id: 5,
      uuid: STORE_UUID,
      name: 'Tienda',
      fiscalRegime,
    });

    it.each([[FiscalRegime.CUOTA_FIJA], [null]])(
      'encender IVA sobre régimen %s lo deja en GENERAL',
      async (previous) => {
        const store = existingStore(previous);
        repo(Store).findOne.mockResolvedValue(store);
        repo(StoreSetting).findOne.mockResolvedValue({
          id: 1,
          taxEnabled: false,
        });

        const result = await service.setTaxEnabled(STORE_UUID, true, 9);

        expect(result.message).toBe('Ahora cobra IVA.');
        expect(store.fiscalRegime).toBe(FiscalRegime.GENERAL);
        expect(repo(Store).save).toHaveBeenCalledWith(store);
        expect(repo(StoreSetting).save).toHaveBeenCalledWith(
          expect.objectContaining({ taxEnabled: true }),
        );
        expect(record).toHaveBeenCalledTimes(1);
      },
    );

    it('apagar IVA no toca el régimen', async () => {
      const store = existingStore(FiscalRegime.GENERAL);
      repo(Store).findOne.mockResolvedValue(store);
      repo(StoreSetting).findOne.mockResolvedValue({ id: 1, taxEnabled: true });

      const result = await service.setTaxEnabled(STORE_UUID, false, 9);

      expect(result.message).toBe('Ya no cobra IVA.');
      expect(store.fiscalRegime).toBe(FiscalRegime.GENERAL);
      expect(repo(Store).save).not.toHaveBeenCalled();
    });

    it('si falta la fila de ajustes la crea con taxEnabled y país fiscal', async () => {
      repo(Store).findOne.mockResolvedValue(
        existingStore(FiscalRegime.GENERAL),
      );

      await service.setTaxEnabled(STORE_UUID, true, 9);

      expect(repo(StoreSetting).create).toHaveBeenCalledWith(
        expect.objectContaining({
          storeId: 5,
          taxEnabled: false,
          fiscalCountryCode: 'NI',
        }),
      );
      expect(repo(StoreSetting).save).toHaveBeenCalledWith(
        expect.objectContaining({ taxEnabled: true }),
      );
    });

    it('apagar IVA sobre una tienda sin fila de ajustes responde "Sin cambios."', async () => {
      repo(Store).findOne.mockResolvedValue(existingStore(null));

      const result = await service.setTaxEnabled(STORE_UUID, false, 9);

      expect(result.message).toBe('Sin cambios.');
      expect(repo(StoreSetting).save).not.toHaveBeenCalled();
      expect(record).not.toHaveBeenCalled();
    });

    it('uuid inexistente lanza NotFoundException', async () => {
      await expect(service.setTaxEnabled(STORE_UUID, true, 9)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('create (RUC y régimen)', () => {
    const baseInput = (
      overrides: Partial<CreateStoreInput> = {},
    ): CreateStoreInput => ({
      ownerFirstname: 'Ana',
      ownerLastname: 'López',
      ownerEmail: 'ana@example.com',
      ownerPassword: 'password123',
      businessTypeUuid: STORE_UUID,
      planCode: 'BASIC',
      name: 'Pulpería',
      ...overrides,
    });

    beforeEach(() => {
      repo(BusinessType).findOne.mockResolvedValue({ id: 2 });
      repo(Plan).findOne.mockResolvedValue({ id: 3, code: 'BASIC' });
    });

    it('RUC inválido lanza error y no abre la transacción', async () => {
      await expect(
        service.create(baseInput({ taxId: '123' }), 1),
      ).rejects.toThrow(RUC_FORMAT_MESSAGE);
      expect(repo(Store).save).not.toHaveBeenCalled();
    });

    it('RUC con guiones se guarda normalizado y se infiere la persona', async () => {
      await service.create(baseInput({ taxId: 'j031-0000000000' }), 1);

      expect(repo(Store).create).toHaveBeenCalledWith(
        expect.objectContaining({
          taxId: 'J0310000000000',
          taxpayerPersonType: TaxpayerPersonType.JURIDICA,
          fiscalRegime: null,
        }),
      );
    });

    it('cédula (13 dígitos + letra) infiere persona natural', async () => {
      await service.create(baseInput({ taxId: '0010101800001A' }), 1);

      expect(repo(Store).create).toHaveBeenCalledWith(
        expect.objectContaining({
          taxpayerPersonType: TaxpayerPersonType.NATURAL,
        }),
      );
    });

    it('taxEnabled true fija el régimen en GENERAL', async () => {
      await service.create(baseInput({ taxEnabled: true }), 1);

      expect(repo(Store).create).toHaveBeenCalledWith(
        expect.objectContaining({ fiscalRegime: FiscalRegime.GENERAL }),
      );
    });
  });
});
