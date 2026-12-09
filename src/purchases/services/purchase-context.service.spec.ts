import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { PurchaseContextService } from './purchase-context.service';

const SCOPE = new TenantScope(1, 1, [5], 5);

describe('PurchaseContextService', () => {
  let service: PurchaseContextService;
  let query: jest.Mock;

  beforeEach(async () => {
    query = jest.fn();
    const module = await Test.createTestingModule({
      providers: [
        PurchaseContextService,
        { provide: getDataSourceToken(), useValue: { query } },
      ],
    }).compile();
    service = module.get(PurchaseContextService);
  });

  describe('variants', () => {
    it('devuelve el id como número aunque pg entregue el bigint como string', async () => {
      // Regresión: con id '2' los mapas por id de los impuestos de la variante
      // no encontraban nada y la devolución sin compra de origen salía sin IVA.
      const manager = {
        find: jest.fn().mockResolvedValue([
          {
            id: '2',
            uuid: 'v-omega',
            sku: 'OMEGA-3',
            name: null,
            costPrice: '100.00',
            product: { name: 'Omega 3 vitamina' },
          },
        ]),
      } as unknown as EntityManager;

      const variants = await service.variants(manager, 5, ['v-omega']);

      expect(variants.get('v-omega')).toEqual({
        id: 2,
        uuid: 'v-omega',
        sku: 'OMEGA-3',
        name: 'Omega 3 vitamina',
        costPrice: 100,
      });
    });
  });

  describe('load', () => {
    it('expone el hoy calculado en la zona de la sucursal o la tienda', async () => {
      query.mockResolvedValue([
        {
          currency_code: 'NIO',
          tax_enabled: true,
          fiscal_regime: null,
          branch_id: '7',
          today: '2026-12-08',
        },
      ]);

      const context = await service.load(SCOPE, 'branch-uuid');

      expect(context.today).toBe('2026-12-08');
      const [sql] = query.mock.calls[0] as [string];
      expect(sql).toContain("coalesce(NULLIF(bs.timezone, ''), s.timezone)");
    });
  });
});
