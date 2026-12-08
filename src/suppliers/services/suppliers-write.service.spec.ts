import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { RUC_FORMAT_MESSAGE } from '../../utils/ruc';
import { SuppliersWriteService } from './suppliers-write.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));

const SCOPE = new TenantScope(1, 1, [5], 5);
const STORE_UUID = '11111111-1111-4111-8111-111111111111';
const SUPPLIER_UUID = '22222222-2222-4222-8222-222222222222';

describe('SuppliersWriteService (RUC)', () => {
  let service: SuppliersWriteService;
  let supplier: Record<string, unknown>;
  let update: jest.Mock;
  let findOne: jest.Mock;

  beforeEach(async () => {
    supplier = {
      id: 7,
      storeUuid: STORE_UUID,
      uuid: SUPPLIER_UUID,
      taxId: '123',
    };
    update = jest.fn().mockResolvedValue(undefined);
    findOne = jest.fn(() => Promise.resolve(supplier));
    const manager = {
      findOne,
      update,
      save: jest.fn(),
      create: jest.fn(),
    };
    const module = await Test.createTestingModule({
      providers: [
        SuppliersWriteService,
        {
          provide: getDataSourceToken(),
          useValue: {
            transaction: (callback: (m: unknown) => unknown) =>
              callback(manager),
          },
        },
      ],
    }).compile();
    service = module.get(SuppliersWriteService);
  });

  it('regresión: RUC legado inválido sin cambio + teléfono nuevo guarda sin tocar taxId', async () => {
    await service.update(SCOPE, {
      storeUuid: STORE_UUID,
      uuid: SUPPLIER_UUID,
      taxId: '123',
      phone: '8888-0000',
    });
    expect(update).toHaveBeenCalledWith(expect.anything(), 7, {
      phone: '8888-0000',
    });
  });

  it('RUC vacío persiste null', async () => {
    await service.update(SCOPE, {
      storeUuid: STORE_UUID,
      uuid: SUPPLIER_UUID,
      taxId: '',
    });
    expect(update).toHaveBeenCalledWith(expect.anything(), 7, { taxId: null });
  });

  it('RUC nuevo inválido lanza error', async () => {
    await expect(
      service.update(SCOPE, {
        storeUuid: STORE_UUID,
        uuid: SUPPLIER_UUID,
        taxId: '456',
      }),
    ).rejects.toThrow(RUC_FORMAT_MESSAGE);
    expect(update).not.toHaveBeenCalled();
  });

  it('RUC nuevo válido se guarda normalizado', async () => {
    await service.update(SCOPE, {
      storeUuid: STORE_UUID,
      uuid: SUPPLIER_UUID,
      taxId: 'j031-0000000000',
    });
    expect(update).toHaveBeenCalledWith(expect.anything(), 7, {
      taxId: 'J0310000000000',
    });
  });

  it('alta con RUC inválido lanza error', async () => {
    // El código del proveedor está libre.
    findOne.mockResolvedValue(null);
    await expect(
      service.create(SCOPE, {
        storeUuid: STORE_UUID,
        businessName: 'Distribuidora',
        taxId: 'xyz',
      }),
    ).rejects.toThrow(RUC_FORMAT_MESSAGE);
  });
});
