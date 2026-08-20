import { Brand } from '../../../products/entities/brand.entity';
import { Category } from '../../../products/entities/category.entity';
import { ProductVariant } from '../../../products/entities/product-variant.entity';
import { Tax } from '../../../products/entities/tax.entity';
import { Unit } from '../../../products/entities/unit.entity';
import { CatalogSetupService } from '../../../products/services/catalog-setup.service';
import { ProductsWriteService } from '../../../products/services/products-write.service';
import { BRANDS, CATEGORIES, PRODUCTS, UNITS } from './data';
import { DemoContext } from './context';

/**
 * El catálogo: categorías, marcas, unidades, el IVA y treinta y cuatro
 * artículos con su existencia inicial.
 *
 * **La existencia inicial va por `openingStock` de la variante**, que es la vía
 * que usa la pantalla de alta. Escribir `inventory_balances` a mano dejaría el
 * saldo sin su movimiento de entrada, y el libro de inventario abriría con
 * cuatrocientos metros de cable que llegaron de ninguna parte.
 *
 * **El impuesto se crea antes que los productos** y se ata a cada variante en el
 * alta. En Nicaragua el precio de ferretería se rotula con IVA incluido, así que
 * el impuesto va inclusivo: los 320 córdobas del martillo son lo que paga el
 * cliente, no la base.
 */

/** El mapa de lo sembrado, para que las ventas sepan qué vender. */
export interface CatalogIndex {
  /** `sku` → uuid de la variante. */
  variantBySku: Map<string, string>;
  /** `sku` → precio de mostrador, para armar carritos con importes creíbles. */
  priceBySku: Map<string, number>;
  /** Código de categoría → uuid, para las reglas de comisión por categoría. */
  categoryByCode: Map<string, string>;
  taxUuid: string | null;
}

export const seedCatalog = async (ctx: DemoContext): Promise<CatalogIndex> => {
  const setup = ctx.get(CatalogSetupService);
  const products = ctx.get(ProductsWriteService);

  const categoryRepo = ctx.dataSource.getRepository(Category);
  const brandRepo = ctx.dataSource.getRepository(Brand);
  const unitRepo = ctx.dataSource.getRepository(Unit);
  const taxRepo = ctx.dataSource.getRepository(Tax);
  const variantRepo = ctx.dataSource.getRepository(ProductVariant);

  // ─── El impuesto ──────────────────────────────────────────────────────────

  let tax = await taxRepo.findOne({
    where: { storeId: ctx.storeId, code: 'IVA' },
  });
  if (!tax) {
    await setup.createTax(ctx.scope, {
      storeUuid: ctx.storeUuid,
      name: 'IVA 15 %',
      code: 'IVA',
      // **En fracción, no en porcentaje.** El DTO lo dice y además lo valida
      // con `@Max(1)`, pero llamar al servicio directamente **no dispara
      // class-validator** —eso corre en la capa de GraphQL—, así que la siembra
      // tiene que respetar el contrato a mano. Con `15` la venta salía con un
      // subtotal dividido entre dieciséis: un martillo de 320 con base 20.
      rate: 0.15,
      isInclusive: true,
    });
    tax = await taxRepo.findOneOrFail({
      where: { storeId: ctx.storeId, code: 'IVA' },
    });
  }

  // ─── Categorías, marcas y unidades ────────────────────────────────────────

  for (const item of CATEGORIES) {
    const exists = await categoryRepo.findOne({
      where: { storeId: ctx.storeId, code: item.code },
    });
    if (exists) continue;
    await setup.createCategory(ctx.scope, {
      storeUuid: ctx.storeUuid,
      name: item.name,
      code: item.code,
    });
  }

  for (const item of BRANDS) {
    const exists = await brandRepo.findOne({
      where: { storeId: ctx.storeId, code: item.code },
    });
    if (exists) continue;
    await setup.createBrand(ctx.scope, {
      storeUuid: ctx.storeUuid,
      name: item.name,
      code: item.code,
    });
  }

  for (const item of UNITS) {
    const exists = await unitRepo.findOne({
      where: { storeId: ctx.storeId, code: item.code },
    });
    if (exists) continue;
    await setup.createUnit(ctx.scope, {
      storeUuid: ctx.storeUuid,
      name: item.name,
      code: item.code,
      abbreviation: item.abbreviation,
      decimalAllowed: item.decimalAllowed,
    });
  }

  const categories = await categoryRepo.find({
    where: { storeId: ctx.storeId },
  });
  const brands = await brandRepo.find({ where: { storeId: ctx.storeId } });
  const units = await unitRepo.find({ where: { storeId: ctx.storeId } });

  const categoryByCode = new Map(
    categories.map((row) => [row.code ?? '', row.uuid]),
  );
  const brandByCode = new Map(brands.map((row) => [row.code ?? '', row.uuid]));
  const unitByCode = new Map(units.map((row) => [row.code, row.uuid]));

  ctx.log(
    'catálogo',
    `${categories.length} categorías, ${brands.length} marcas, ${units.length} unidades`,
  );

  // ─── Los artículos ────────────────────────────────────────────────────────

  let created = 0;
  for (const item of PRODUCTS) {
    const exists = await variantRepo.findOne({
      where: { storeId: ctx.storeId, sku: item.sku },
    });
    if (exists) continue;

    await products.createProduct(ctx.scope, ctx.ownerUserId, {
      storeUuid: ctx.storeUuid,
      branchUuid: ctx.branchUuid,
      name: item.name,
      categoryUuid: categoryByCode.get(item.category),
      brandUuid: brandByCode.get(item.brand),
      variants: [
        {
          sku: item.sku,
          basePrice: item.price,
          costPrice: item.cost,
          unitUuid: unitByCode.get(item.unit),
          taxUuids: [tax.uuid],
          barcodes: [{ barcode: item.barcode }],
          openingStock: item.stock,
        },
      ],
    });
    created += 1;
  }

  const variants = await variantRepo.find({ where: { storeId: ctx.storeId } });

  ctx.log(
    'catálogo',
    created > 0
      ? `${created} artículos creados con su existencia inicial`
      : `${variants.length} artículos ya estaban`,
  );

  return {
    variantBySku: new Map(variants.map((row) => [row.sku, row.uuid])),
    priceBySku: new Map(PRODUCTS.map((item) => [item.sku, item.price])),
    categoryByCode,
    taxUuid: tax.uuid,
  };
};
