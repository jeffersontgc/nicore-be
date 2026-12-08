import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';

import { AuditWriterService } from '../../audit/services/audit-writer.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { BranchSetting } from '../entities/branch-setting.entity';
import { Store } from '../entities/store.entity';
import { StoreBranch } from '../entities/store-branch.entity';
import { UpdateBranchInput } from '../dto/branch.input';
import { BranchesService } from './branches.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));

const BRANCH_UUID = '22222222-2222-4222-8222-222222222222';
const SCOPE = new TenantScope(1, 1, [5], 5);

const buildBranch = (overrides: Record<string, unknown> = {}) => ({
  id: 7,
  uuid: BRANCH_UUID,
  storeId: 5,
  name: 'Central',
  code: 'CEN',
  invoiceSeries: null as string | null,
  dgiAuthorizationNumber: null as string | null,
  dgiAuthorizationDate: null as string | null,
  ...overrides,
});

const input = (overrides: Partial<UpdateBranchInput> = {}) => ({
  uuid: BRANCH_UUID,
  ...overrides,
});

describe('BranchesService.update (facturación)', () => {
  let service: BranchesService;
  let branch: ReturnType<typeof buildBranch>;
  let branchesFindOne: jest.Mock;
  let save: jest.Mock;
  let record: jest.Mock;
  let managerQuery: jest.Mock;
  let hasIssuedInvoice: boolean;
  let lockedSeries: string | null;

  beforeEach(async () => {
    branch = buildBranch();
    hasIssuedInvoice = false;
    lockedSeries = null;
    save = jest.fn((entity: unknown) => Promise.resolve(entity));
    record = jest.fn().mockResolvedValue(undefined);
    managerQuery = jest.fn((sql: string) => {
      if (sql.includes('FOR NO KEY UPDATE')) {
        return Promise.resolve([{ invoice_series: lockedSeries }]);
      }
      if (sql.includes('document_sequences')) {
        return Promise.resolve(hasIssuedInvoice ? [{ one: 1 }] : []);
      }
      return Promise.resolve([]);
    });

    // El primer findOne es la lectura de la sucursal; los siguientes, la
    // búsqueda de series ajenas (assertInvoiceSeriesIsFree).
    branchesFindOne = jest.fn((options: { where: Record<string, unknown> }) =>
      Promise.resolve(options.where.invoiceSeries ? null : branch),
    );
    const manager = {
      query: managerQuery,
      getRepository: () => ({ save }),
    };

    const module = await Test.createTestingModule({
      providers: [
        BranchesService,
        {
          provide: getRepositoryToken(StoreBranch),
          useValue: { findOne: branchesFindOne },
        },
        {
          provide: getRepositoryToken(Store),
          useValue: {
            findOne: jest
              .fn()
              .mockResolvedValue({ timezone: 'America/Managua' }),
          },
        },
        { provide: getRepositoryToken(BranchSetting), useValue: {} },
        {
          provide: getDataSourceToken(),
          useValue: {
            transaction: (cb: (m: unknown) => unknown) => cb(manager),
          },
        },
        { provide: AuditWriterService, useValue: { record } },
      ],
    }).compile();
    service = module.get(BranchesService);
  });

  it("normaliza 'a' a 'A' y lo audita", async () => {
    await service.update(input({ invoiceSeries: ' a ' }), SCOPE, 1);
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ invoiceSeries: 'A' }),
    );
    expect(
      (record.mock.calls as Array<[{ changes: unknown }]>)[0][0].changes,
    ).toEqual([{ fieldName: 'invoiceSeries', oldValue: '', newValue: 'A' }]);
  });

  it.each(['V', 'nc', 'PAUSA', 'ABCDEF', 'A-1'])(
    'rechaza la serie %s (E10)',
    async (series) => {
      await expect(
        service.update(input({ invoiceSeries: series }), SCOPE, 1),
      ).rejects.toThrow(BadRequestException);
      expect(save).not.toHaveBeenCalled();
    },
  );

  it('serie usada por otra sucursal da Conflict con su nombre (E11)', async () => {
    branchesFindOne.mockImplementation(
      (options: { where: Record<string, unknown> }) =>
        Promise.resolve(
          options.where.invoiceSeries ? { name: 'Mercado' } : branch,
        ),
    );
    await expect(
      service.update(input({ invoiceSeries: 'A' }), SCOPE, 1),
    ).rejects.toThrow(
      new ConflictException('La serie A ya la usa la sucursal Mercado.'),
    );
  });

  describe('con una factura ya emitida', () => {
    beforeEach(() => {
      branch = buildBranch({ invoiceSeries: 'A' });
      lockedSeries = 'A';
      hasIssuedInvoice = true;
    });

    it('cambiar la serie da E8', async () => {
      await expect(
        service.update(input({ invoiceSeries: 'B' }), SCOPE, 1),
      ).rejects.toThrow('Esta serie ya emitió facturas y no se puede cambiar.');
      expect(save).not.toHaveBeenCalled();
    });

    it('quitar la serie da E8', async () => {
      await expect(
        service.update(input({ invoiceSeries: '' }), SCOPE, 1),
      ).rejects.toThrow(BadRequestException);
    });

    it('mandar la misma serie no es error ni cambio', async () => {
      const result = await service.update(
        input({ invoiceSeries: 'a' }),
        SCOPE,
        1,
      );
      expect(result.message).toBe('Sin cambios');
    });

    it('la autorización sí se puede cambiar', async () => {
      await service.update(
        input({ dgiAuthorizationNumber: 'AUT-9' }),
        SCOPE,
        1,
      );
      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({ dgiAuthorizationNumber: 'AUT-9' }),
      );
    });
  });

  describe('autorización', () => {
    it('fecha sin número da E9', async () => {
      await expect(
        service.update(input({ dgiAuthorizationDate: '2026-01-15' }), SCOPE, 1),
      ).rejects.toThrow('La fecha de autorización va junto con su número.');
    });

    it('fecha futura da E12', async () => {
      await expect(
        service.update(
          input({
            dgiAuthorizationNumber: 'AUT-1',
            dgiAuthorizationDate: '2999-01-01',
          }),
          SCOPE,
          1,
        ),
      ).rejects.toThrow('La fecha de autorización no puede ser futura.');
    });

    it.each(['2026-13-45', '2026-02-31'])(
      'fecha inexistente %s da E12 y no un error 500',
      async (date) => {
        await expect(
          service.update(
            input({
              dgiAuthorizationNumber: 'AUT-1',
              dgiAuthorizationDate: date,
            }),
            SCOPE,
            1,
          ),
        ).rejects.toThrow(BadRequestException);
      },
    );

    it('número y fecha válidos se guardan', async () => {
      await service.update(
        input({
          dgiAuthorizationNumber: ' AUT-1 ',
          dgiAuthorizationDate: '2026-01-15',
        }),
        SCOPE,
        1,
      );
      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({
          dgiAuthorizationNumber: 'AUT-1',
          dgiAuthorizationDate: '2026-01-15',
        }),
      );
    });

    it('dgiAuthorizationDate: null la borra', async () => {
      branch = buildBranch({
        dgiAuthorizationNumber: 'AUT-1',
        dgiAuthorizationDate: '2026-01-15',
      });
      await service.update(input({ dgiAuthorizationDate: null }), SCOPE, 1);
      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({ dgiAuthorizationDate: null }),
      );
    });
  });
});
