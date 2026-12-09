import { NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { TaxClassification } from '../../utils/enums';
import { loadCatalogTaxes, loadVariantTaxes } from './purchase-vat.queries';

const UUID_A = '00000000-0000-4000-8000-00000000000a';
const UUID_B = '00000000-0000-4000-8000-00000000000b';

const managerWith = (rows: unknown[]) => {
  const query = jest.fn().mockResolvedValue(rows);
  return { manager: { query } as unknown as EntityManager, query };
};

describe('loadCatalogTaxes', () => {
  it('sin uuids no consulta', async () => {
    const { manager, query } = managerWith([]);
    await expect(loadCatalogTaxes(manager, 5, [])).resolves.toEqual(new Map());
    expect(query).not.toHaveBeenCalled();
  });

  it('devuelve los impuestos con tasa numérica y filtra por tienda y activos', async () => {
    const { manager, query } = managerWith([
      {
        id: '1',
        uuid: UUID_A,
        name: 'IVA',
        rate: '0.1500',
        classification: TaxClassification.GRAVADO,
      },
    ]);
    const result = await loadCatalogTaxes(manager, 5, [UUID_A, UUID_A]);
    expect(result.get(UUID_A)).toEqual({
      taxId: 1,
      uuid: UUID_A,
      name: 'IVA',
      rate: 0.15,
      classification: TaxClassification.GRAVADO,
    });
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('t.store_id = $1');
    expect(sql).toContain('t.is_active = true');
    expect(params).toEqual([5, [UUID_A]]);
  });

  it('si falta alguno (inexistente, ajeno o retirado) lanza 404 con su uuid', async () => {
    const { manager } = managerWith([
      {
        id: '1',
        uuid: UUID_A,
        name: 'IVA',
        rate: '0.15',
        classification: TaxClassification.GRAVADO,
      },
    ]);
    await expect(
      loadCatalogTaxes(manager, 5, [UUID_A, UUID_B]),
    ).rejects.toThrow(
      new NotFoundException(`El impuesto ${UUID_B} no existe o está retirado.`),
    );
  });
});

describe('loadVariantTaxes', () => {
  it('agrupa por variante y deja fuera las que no tienen impuestos', async () => {
    const { manager } = managerWith([
      {
        product_variant_id: '100',
        id: '1',
        uuid: UUID_A,
        name: 'IVA',
        rate: '0.15',
        classification: TaxClassification.GRAVADO,
      },
    ]);
    const result = await loadVariantTaxes(manager, 5, [100, 101]);
    expect(result.get(100)).toHaveLength(1);
    expect(result.has(101)).toBe(false);
  });
});
