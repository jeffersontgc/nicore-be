import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';

import { AuditWriterService } from '../../audit/services/audit-writer.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { TaxClassification } from '../../utils/enums';
import { PriceList } from '../entities/price-list.entity';
import { Brand } from '../entities/brand.entity';
import { Category } from '../entities/category.entity';
import { Tax } from '../entities/tax.entity';
import { Unit } from '../entities/unit.entity';
import {
  GRAVADO_NEEDS_RATE_MESSAGE,
  NON_GRAVADO_NEEDS_ZERO_RATE_MESSAGE,
} from '../tax-classification.rules';
import { CatalogMaintenanceService } from './catalog-maintenance.service';
import { CatalogSetupService } from './catalog-setup.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));

const SCOPE = new TenantScope(1, 1, [5], 5);
const STORE_UUID = '11111111-1111-4111-8111-111111111111';
const TAX_UUID = '22222222-2222-4222-8222-222222222222';

describe('Catálogo de impuestos · clasificación', () => {
  let setup: CatalogSetupService;
  let maintenance: CatalogMaintenanceService;
  let taxRepo: {
    exists: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
  };
  let stored: Partial<Tax>;

  beforeEach(async () => {
    stored = {
      id: 3,
      uuid: TAX_UUID,
      storeId: 5,
      code: 'IVA',
      name: 'IVA',
      rate: 0.15,
      isInclusive: true,
      classification: TaxClassification.GRAVADO,
    };
    taxRepo = {
      exists: jest.fn().mockResolvedValue(false),
      create: jest.fn((data: object) => ({ ...data })),
      save: jest.fn((tax: object) => Promise.resolve({ ...tax })),
      findOne: jest.fn(() => Promise.resolve({ ...stored })),
    };
    const manager = {};
    const module = await Test.createTestingModule({
      providers: [
        CatalogSetupService,
        CatalogMaintenanceService,
        { provide: getRepositoryToken(Tax), useValue: taxRepo },
        { provide: getRepositoryToken(Category), useValue: {} },
        { provide: getRepositoryToken(Unit), useValue: {} },
        { provide: getRepositoryToken(Brand), useValue: {} },
        { provide: getRepositoryToken(PriceList), useValue: {} },
        {
          provide: getDataSourceToken(),
          useValue: {
            transaction: (cb: (m: unknown) => unknown) => cb(manager),
          },
        },
        { provide: AuditWriterService, useValue: { record: jest.fn() } },
      ],
    }).compile();
    setup = module.get(CatalogSetupService);
    maintenance = module.get(CatalogMaintenanceService);
  });

  const create = (overrides: Record<string, unknown>) =>
    setup.createTax(SCOPE, {
      storeUuid: STORE_UUID,
      name: 'Impuesto',
      code: 'x',
      rate: 0.15,
      ...overrides,
    });
  const update = (overrides: Record<string, unknown>) =>
    maintenance.updateTax(
      SCOPE,
      { storeUuid: STORE_UUID, uuid: TAX_UUID, ...overrides },
      9,
    );

  describe('createTax', () => {
    it('sin clasificación se guarda como GRAVADO', async () => {
      await create({});
      expect(taxRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ classification: TaxClassification.GRAVADO }),
      );
    });

    it('EXENTO con tasa 0,15 → 400', async () => {
      await expect(
        create({ classification: TaxClassification.EXENTO }),
      ).rejects.toThrow(
        new BadRequestException(NON_GRAVADO_NEEDS_ZERO_RATE_MESSAGE),
      );
      expect(taxRepo.save).not.toHaveBeenCalled();
    });

    it('GRAVADO con tasa 0 → 400', async () => {
      await expect(create({ rate: 0 })).rejects.toThrow(
        new BadRequestException(GRAVADO_NEEDS_RATE_MESSAGE),
      );
    });

    it('EXONERADO con tasa 0 se guarda', async () => {
      await create({ classification: TaxClassification.EXONERADO, rate: 0 });
      expect(taxRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          classification: TaxClassification.EXONERADO,
          rate: 0,
        }),
      );
    });
  });

  describe('updateTax', () => {
    it('solo la clasificación a EXENTO sobre un impuesto al 15 % → 400 (estado resultante)', async () => {
      await expect(
        update({ classification: TaxClassification.EXENTO }),
      ).rejects.toThrow(
        new BadRequestException(NON_GRAVADO_NEEDS_ZERO_RATE_MESSAGE),
      );
      expect(taxRepo.save).not.toHaveBeenCalled();
    });

    it('solo la tasa a 0 sobre un GRAVADO → 400', async () => {
      await expect(update({ rate: 0 })).rejects.toThrow(
        new BadRequestException(GRAVADO_NEEDS_RATE_MESSAGE),
      );
    });

    it('EXENTO + rate 0 → ok y guarda ambos', async () => {
      await update({ classification: TaxClassification.EXENTO, rate: 0 });
      expect(taxRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          classification: TaxClassification.EXENTO,
          rate: 0,
        }),
      );
    });

    it('editar solo el nombre de un exento legado coherente no revalida contra otra tasa', async () => {
      stored = {
        ...stored,
        rate: 0,
        classification: TaxClassification.EXENTO,
      };
      await expect(update({ name: 'Exento canasta' })).resolves.toEqual(
        expect.objectContaining({ status: 'ok' }),
      );
    });
  });
});
