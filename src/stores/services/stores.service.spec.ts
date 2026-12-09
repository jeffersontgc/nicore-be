import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { BusinessType } from '../entities/business-type.entity';
import { StoreBranch } from '../entities/store-branch.entity';
import { Store } from '../entities/store.entity';
import { StoresService } from './stores.service';

describe('StoresService.findBranchesByStore', () => {
  const branchesRepo = { find: jest.fn() };

  const buildService = async (): Promise<StoresService> => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        StoresService,
        { provide: getRepositoryToken(Store), useValue: {} },
        { provide: getRepositoryToken(BusinessType), useValue: {} },
        { provide: getRepositoryToken(StoreBranch), useValue: branchesRepo },
      ],
    }).compile();
    return moduleRef.get(StoresService);
  };

  beforeEach(() => branchesRepo.find.mockReset());

  // Regresión: sin la relación, `settings` llegaba null y el frontend nunca
  // usaba la zona horaria propia de la sucursal para proponer "hoy".
  it('carga settings para que el shell reciba la zona de la sucursal', async () => {
    const branch = {
      id: 1,
      name: 'Principal',
      settings: { timezone: 'America/Panama' },
    };
    branchesRepo.find.mockResolvedValue([branch]);
    const service = await buildService();

    const result = await service.findBranchesByStore({
      effectiveStoreIds: [1],
    } as unknown as TenantScope);

    expect(result[0].settings?.timezone).toBe('America/Panama');
    expect(branchesRepo.find).toHaveBeenCalledWith(
      expect.objectContaining({ relations: { settings: true } }),
    );
  });
});
