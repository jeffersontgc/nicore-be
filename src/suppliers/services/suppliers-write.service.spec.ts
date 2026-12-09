import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { FiscalRegime } from '../../utils/enums';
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
  let create: jest.Mock;

  beforeEach(async () => {
    supplier = {
      id: 7,
      storeUuid: STORE_UUID,
      uuid: SUPPLIER_UUID,
      taxId: '123',
    };
    update = jest.fn().mockResolvedValue(undefined);
    findOne = jest.fn(() => Promise.resolve(supplier));
    create = jest.fn((_entity: unknown, data: object) => data);
    const manager = {
      findOne,
      update,
      save: jest.fn((row: object) => Promise.resolve({ uuid: 'u', ...row })),
      create,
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

  describe('régimen fiscal del proveedor', () => {
    it('el alta guarda fiscalRegime; omitido queda sin declarar', async () => {
      findOne.mockResolvedValue(null);
      await service.create(SCOPE, {
        storeUuid: STORE_UUID,
        businessName: 'Don Pedro',
        fiscalRegime: FiscalRegime.CUOTA_FIJA,
      });
      expect(create).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ fiscalRegime: FiscalRegime.CUOTA_FIJA }),
      );

      await service.create(SCOPE, {
        storeUuid: STORE_UUID,
        businessName: 'Otra Distribuidora',
      });
      expect(create).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ fiscalRegime: undefined }),
      );
    });

    it('la edición cambia el régimen', async () => {
      await service.update(SCOPE, {
        storeUuid: STORE_UUID,
        uuid: SUPPLIER_UUID,
        fiscalRegime: FiscalRegime.GENERAL,
      });
      expect(update).toHaveBeenCalledWith(expect.anything(), 7, {
        fiscalRegime: FiscalRegime.GENERAL,
      });
    });

    it('omitirlo en la edición no lo toca', async () => {
      await service.update(SCOPE, {
        storeUuid: STORE_UUID,
        uuid: SUPPLIER_UUID,
        phone: '8888-0000',
      });
      const patch = (update.mock.calls as unknown[][])[0][2] as object;
      expect(patch).not.toHaveProperty('fiscalRegime');
    });
  });

  describe('retención IR del proveedor', () => {
    it('el alta guarda el código por defecto y la marca de exento', async () => {
      findOne.mockResolvedValue(null);
      await service.create(SCOPE, {
        storeUuid: STORE_UUID,
        businessName: 'Dra. Pérez',
        irWithholdingCode: '27',
        isIrWithholdingExempt: true,
      });
      expect(create).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({
          irWithholdingCode: '27',
          isIrWithholdingExempt: true,
        }),
      );
    });

    it('omitidos en el alta: automático (sin código) y no exento', async () => {
      findOne.mockResolvedValue(null);
      await service.create(SCOPE, {
        storeUuid: STORE_UUID,
        businessName: 'Otra Distribuidora',
      });
      expect(create).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({
          irWithholdingCode: undefined,
          isIrWithholdingExempt: false,
        }),
      );
    });

    it.each(['21', '99'])(
      'un código que la tienda no retiene (%s) se rechaza en el alta y en la edición',
      async (code) => {
        findOne.mockResolvedValue(null);
        await expect(
          service.create(SCOPE, {
            storeUuid: STORE_UUID,
            businessName: 'Don Pedro',
            irWithholdingCode: code,
          }),
        ).rejects.toThrow(
          `El código ${code} no es de retenciones que hace la tienda.`,
        );

        findOne.mockResolvedValue(supplier);
        await expect(
          service.update(SCOPE, {
            storeUuid: STORE_UUID,
            uuid: SUPPLIER_UUID,
            irWithholdingCode: code,
          }),
        ).rejects.toThrow('no es de retenciones que hace la tienda');
        expect(update).not.toHaveBeenCalled();
      },
    );

    it('la edición cambia el código; null explícito vuelve a automático', async () => {
      await service.update(SCOPE, {
        storeUuid: STORE_UUID,
        uuid: SUPPLIER_UUID,
        irWithholdingCode: '24',
        isIrWithholdingExempt: false,
      });
      expect(update).toHaveBeenLastCalledWith(expect.anything(), 7, {
        irWithholdingCode: '24',
        isIrWithholdingExempt: false,
      });

      await service.update(SCOPE, {
        storeUuid: STORE_UUID,
        uuid: SUPPLIER_UUID,
        irWithholdingCode: null,
      });
      expect(update).toHaveBeenLastCalledWith(expect.anything(), 7, {
        irWithholdingCode: null,
      });
    });

    it('regresión: isIrWithholdingExempt null en la edición se ignora (no 500)', async () => {
      await service.update(SCOPE, {
        storeUuid: STORE_UUID,
        uuid: SUPPLIER_UUID,
        isIrWithholdingExempt: null as unknown as boolean,
        phone: '8888-0000',
      });
      const patch = (update.mock.calls as unknown[][])[0][2] as object;
      expect(patch).not.toHaveProperty('isIrWithholdingExempt');
    });

    it('omitirlos en la edición no los toca', async () => {
      await service.update(SCOPE, {
        storeUuid: STORE_UUID,
        uuid: SUPPLIER_UUID,
        phone: '8888-0000',
      });
      const patch = (update.mock.calls as unknown[][])[0][2] as object;
      expect(patch).not.toHaveProperty('irWithholdingCode');
      expect(patch).not.toHaveProperty('isIrWithholdingExempt');
    });
  });
});
