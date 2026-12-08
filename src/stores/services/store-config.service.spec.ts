import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { AuditWriterService } from '../../audit/services/audit-writer.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { RUC_FORMAT_MESSAGE } from '../../utils/ruc';
import { StoreConfigService } from './store-config.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));

const STORE_UUID = '11111111-1111-4111-8111-111111111111';
const SCOPE = new TenantScope(1, 1, [5], 5);

describe('StoreConfigService.updateProfile (RUC)', () => {
  let service: StoreConfigService;
  let store: Record<string, unknown>;
  let save: jest.Mock;
  let record: jest.Mock;

  beforeEach(async () => {
    store = {
      id: 5,
      uuid: STORE_UUID,
      name: 'Tienda',
      taxId: 'J0310000000000',
    };
    save = jest.fn((entity: unknown) => Promise.resolve(entity));
    record = jest.fn().mockResolvedValue(undefined);
    const manager = { getRepository: () => ({ save }) };
    const dataSource = {
      getRepository: () => ({ findOne: () => Promise.resolve(store) }),
      transaction: (callback: (m: unknown) => unknown) => callback(manager),
    };
    const module = await Test.createTestingModule({
      providers: [
        StoreConfigService,
        { provide: getDataSourceToken(), useValue: dataSource },
        { provide: AuditWriterService, useValue: { record } },
      ],
    }).compile();
    service = module.get(StoreConfigService);
  });

  it('regresión: RUC vacío persiste null (no undefined)', async () => {
    await service.updateProfile({ storeUuid: STORE_UUID, taxId: '' }, SCOPE, 9);
    expect(save).toHaveBeenCalledTimes(1);
    expect(store.taxId).toBeNull();
  });

  it('RUC con guiones y minúsculas se guarda normalizado', async () => {
    store.taxId = null;
    await service.updateProfile(
      { storeUuid: STORE_UUID, taxId: 'j031-0000000000' },
      SCOPE,
      9,
    );
    expect(store.taxId).toBe('J0310000000000');
  });

  it('RUC nuevo inválido lanza error y no guarda', async () => {
    await expect(
      service.updateProfile({ storeUuid: STORE_UUID, taxId: '123' }, SCOPE, 9),
    ).rejects.toThrow(RUC_FORMAT_MESSAGE);
    expect(save).not.toHaveBeenCalled();
  });

  it('regresión: RUC legado inválido sin cambio no bloquea cambiar otro campo', async () => {
    store.taxId = '123';
    const result = await service.updateProfile(
      { storeUuid: STORE_UUID, taxId: '123', phone: '8888-0000' },
      SCOPE,
      9,
    );
    expect(result.message).toBe('Datos guardados: 1 cambio.');
    expect(store.taxId).toBe('123');
    expect(store.phone).toBe('8888-0000');
  });

  it('scope con varias tiendas lanza BadRequestException', async () => {
    await expect(
      service.updateProfile(
        { storeUuid: STORE_UUID },
        new TenantScope(1, 1, [5, 6]),
        9,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
