import { NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { TaxClassification } from '../../utils/enums';
import type { CatalogTax } from './purchase-vat.rules';

interface CatalogTaxRow {
  id: string;
  uuid: string;
  name: string;
  rate: string;
  classification: TaxClassification;
}

const toCatalogTax = (row: CatalogTaxRow): CatalogTax => ({
  taxId: Number(row.id),
  uuid: row.uuid,
  name: row.name,
  rate: Number(row.rate),
  classification: row.classification,
});

/**
 * Impuestos del catálogo por uuid, en una consulta. Lanza `NotFoundException`
 * si alguno no existe, es de otra tienda o está retirado. Compartido por
 * compras y gastos para no duplicar el SQL.
 */
export const loadCatalogTaxes = async (
  manager: EntityManager,
  storeId: number,
  uuids: string[],
): Promise<Map<string, CatalogTax>> => {
  const unique = [...new Set(uuids)];
  if (unique.length === 0) return new Map();

  const rows = await manager.query<CatalogTaxRow[]>(
    `SELECT t.id, t.uuid::text AS uuid, t.name, t.rate::text AS rate,
            t.classification::text AS classification
       FROM taxes t
      WHERE t.store_id = $1 AND t.is_active = true
        AND t.uuid = ANY($2::uuid[])`,
    [storeId, unique],
  );

  const found = new Map(rows.map((row) => [row.uuid, toCatalogTax(row)]));
  const missing = unique.find((uuid) => !found.has(uuid));
  if (missing) {
    throw new NotFoundException(
      `El impuesto ${missing} no existe o está retirado.`,
    );
  }
  return found;
};

/**
 * Impuestos activos asignados a cada variante, en una consulta. Las variantes
 * sin impuestos no aparecen en el mapa.
 */
export const loadVariantTaxes = async (
  manager: EntityManager,
  storeId: number,
  variantIds: number[],
): Promise<Map<number, CatalogTax[]>> => {
  const result = new Map<number, CatalogTax[]>();
  if (variantIds.length === 0) return result;

  const rows = await manager.query<
    Array<CatalogTaxRow & { product_variant_id: string }>
  >(
    `SELECT pvt.product_variant_id, t.id, t.uuid::text AS uuid, t.name,
            t.rate::text AS rate, t.classification::text AS classification
       FROM product_variant_taxes pvt
       JOIN taxes t ON t.id = pvt.tax_id
      WHERE t.store_id = $1 AND t.is_active = true
        AND pvt.product_variant_id = ANY($2::bigint[])
      ORDER BY t.id`,
    [storeId, variantIds],
  );

  for (const row of rows) {
    const key = Number(row.product_variant_id);
    const list = result.get(key) ?? [];
    list.push(toCatalogTax(row));
    result.set(key, list);
  }
  return result;
};
