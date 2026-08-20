import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { ProductStatus, ProductType } from '../../utils/enums';
import { FetchCatalogArgs } from '../dto/fetch-catalog.args';
import { FetchPosCatalogArgs } from '../dto/fetch-pos-catalog.args';
import { FetchProductsArgs } from '../dto/fetch-products.args';
import { CatalogProductsPaginated, VariantStockRow } from '../models/catalog';
import { PosCatalogPaginated } from '../models/pos-catalog';
import { Brand } from '../entities/brand.entity';
import { Category } from '../entities/category.entity';
import { PriceList } from '../entities/price-list.entity';
import { ProductBarcode } from '../entities/product-barcode.entity';
import { ProductVariant } from '../entities/product-variant.entity';
import { Product } from '../entities/product.entity';
import { Tax } from '../entities/tax.entity';
import { Unit } from '../entities/unit.entity';

/**
 * Servicio del catálogo de productos.
 * Solo expone consultas básicas (sin mutaciones por ahora).
 */
@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly productRepo: Repository<Product>,
    @InjectRepository(Category)
    private readonly categoryRepo: Repository<Category>,
    @InjectRepository(Brand)
    private readonly brandRepo: Repository<Brand>,
    @InjectRepository(Unit)
    private readonly unitRepo: Repository<Unit>,
    @InjectRepository(Tax)
    private readonly taxRepo: Repository<Tax>,
    @InjectRepository(PriceList)
    private readonly priceListRepo: Repository<PriceList>,
    @InjectRepository(ProductBarcode)
    private readonly barcodeRepo: Repository<ProductBarcode>,
  ) {}

  /**
   * La rejilla del punto de venta.
   *
   * Va en SQL directo y no con el query builder porque es **una sola consulta**
   * que cruza cinco tablas —variante, producto, categoría, saldo e impuesto— y
   * devuelve una fila plana. Armarla con relaciones traería el producto entero
   * por cada variante y obligaría a cruzar el saldo aparte; la rejilla se pinta
   * cada vez que el cajero escribe una letra.
   *
   * El saldo entra con `LEFT JOIN`: una variante que nunca se movió en esta
   * sucursal no tiene fila de inventario, y esconderla haría desaparecer del
   * catálogo justo a los productos nuevos.
   */
  async findPosCatalog(
    scope: TenantScope,
    args: FetchPosCatalogArgs,
  ): Promise<PosCatalogPaginated> {
    const { page, take, search, categoryUuid, branchUuid } = args;
    const skip = (page - 1) * take;

    /**
     * El filtro se comparte entre la página y el conteo, así que **solo puede
     * usar los parámetros que las dos consultas referencian**. La sucursal
     * queda fuera y entra como `$4` únicamente en la página: Postgres rechaza
     * una consulta que declara un parámetro sin usarlo —"could not determine
     * data type of parameter"— y la rejilla no cargaba por eso.
     */
    const where = `
        pv.store_id = ANY($1::bigint[])
    AND pv.deleted_at IS NULL
    AND pv.status = 'ACTIVE'
    AND p.deleted_at IS NULL
    AND ($2::uuid IS NULL OR c.uuid = $2::uuid)
    AND (
      $3::text IS NULL
      OR p.name ILIKE '%' || $3 || '%'
      OR pv.sku ILIKE '%' || $3 || '%'
      OR EXISTS (
        SELECT 1 FROM product_barcodes b
         WHERE b.product_variant_id = pv.id AND b.barcode = $3
      )
    )`;

    const whereParams = [
      scope.effectiveStoreIds,
      categoryUuid ?? null,
      search?.trim() || null,
    ];

    const rows: Array<Record<string, string | null>> =
      await this.productRepo.query(
        `
      SELECT pv.uuid::text                      AS variant_uuid,
             p.name                             AS product_name,
             pv.name                            AS variant_name,
             pv.sku                             AS sku,
             c.uuid::text                       AS category_uuid,
             coalesce(c.name, 'Sin categoría')  AS category_name,
             pv.base_price                      AS price,
             coalesce(bal.quantity, 0)          AS stock,
             coalesce(u.abbreviation, u.code, 'u') AS unit,
             EXISTS (
               SELECT 1 FROM product_variant_taxes pvt
                 JOIN taxes t ON t.id = pvt.tax_id AND t.is_active = true
                WHERE pvt.product_variant_id = pv.id
             )                                  AS is_taxed
        FROM product_variants pv
        JOIN products p        ON p.id = pv.product_id
        LEFT JOIN categories c ON c.id = p.category_id
        LEFT JOIN units u      ON u.id = pv.unit_id
        LEFT JOIN inventory_balances bal
               ON bal.product_variant_id = pv.id
              AND bal.store_branch_id = (
                SELECT id FROM store_branches WHERE uuid = $4::uuid
              )
       WHERE ${where}
       ORDER BY p.name, pv.sku
       LIMIT $5 OFFSET $6
      `,
        [...whereParams, branchUuid, take, skip],
      );

    const [count]: Array<{ total: string }> = await this.productRepo.query(
      `
      SELECT count(*) AS total
        FROM product_variants pv
        JOIN products p        ON p.id = pv.product_id
        LEFT JOIN categories c ON c.id = p.category_id
       WHERE ${where}
      `,
      whereParams,
    );

    const total = Number(count.total);
    const lastPage = Math.ceil(total / take) || 1;

    return {
      data: rows.map((row) => ({
        variantUuid: row.variant_uuid as string,
        productName: row.product_name as string,
        variantName: row.variant_name,
        sku: row.sku as string,
        categoryUuid: row.category_uuid,
        categoryName: row.category_name as string,
        price: Number(row.price),
        stock: Number(row.stock),
        unit: row.unit as string,
        isTaxed: String(row.is_taxed) === 'true',
      })),
      total,
      currentPage: page,
      prevPage: page - 1 < 1 ? null : page - 1,
      nextPage: page + 1 > lastPage ? null : page + 1,
      lastPage,
    };
  }

  /**
   * Resuelve un código de barras a su variante. Es la consulta del escaneo en
   * caja, así que va contra el índice único `(store_id, barcode)`: coincidencia
   * exacta, sin `ILIKE` ni comodines. El cajero pasa treinta productos
   * seguidos y cada uno tiene que resolver en un viaje.
   *
   * El alcance entra en el `where`: un código de otra tienda es "no
   * encontrado", no un producto ajeno en pantalla.
   */
  async findVariantByBarcode(
    scope: TenantScope,
    barcode: string,
  ): Promise<ProductVariant> {
    const found = await this.barcodeRepo.findOne({
      where: { barcode, storeId: In(scope.effectiveStoreIds) },
      relations: { productVariant: { product: true, unit: true } },
    });
    if (!found) {
      throw new NotFoundException(`Código ${barcode} no encontrado`);
    }
    return found.productVariant;
  }

  /** Listado paginado de productos con búsqueda y filtros opcionales. */
  async findAll(scope: TenantScope, args: FetchProductsArgs) {
    const { page, take, search, categoryUuid, brandUuid, status } = args;
    const skip = (page - 1) * take;

    // El alcance va primero y no es negociable: cualquier filtro posterior
    // acota dentro de las tiendas del usuario, nunca fuera.
    const baseWhere: FindOptionsWhere<Product> = {
      storeId: In(scope.effectiveStoreIds),
    };
    if (status) baseWhere.status = status;
    if (categoryUuid) baseWhere.category = { uuid: categoryUuid };
    if (brandUuid) baseWhere.brand = { uuid: brandUuid };

    const where = search
      ? [{ ...baseWhere, name: ILike(`%${search}%`) }]
      : baseWhere;

    const [data, total] = await this.productRepo.findAndCount({
      where,
      relations: { category: true, brand: true },
      skip,
      take,
      order: { createdAt: 'DESC' },
    });
    const lastPage = Math.ceil(total / take);
    return {
      data,
      total,
      currentPage: page,
      prevPage: page - 1 < 1 ? null : page - 1,
      nextPage: page + 1 > lastPage ? null : page + 1,
      lastPage,
    };
  }

  /**
   * Obtiene un producto por su uuid con sus relaciones directas.
   *
   * El alcance entra en el `where`, no en una comprobación posterior: así un
   * producto de otra tienda devuelve "no encontrado" en lugar de revelar que
   * existe pero no es accesible.
   *
   * Las variantes vienen con su unidad y sus códigos porque la pantalla de
   * detalle los pinta siempre: pedirlos aparte serían dos viajes más por cada
   * variante para dibujar la misma tabla.
   */
  async findOne(scope: TenantScope, uuid: string): Promise<Product> {
    const product = await this.productRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: {
        category: true,
        brand: true,
        variants: { unit: true, barcodes: true },
      },
      order: { variants: { isDefault: 'DESC', id: 'ASC' } },
    });
    if (!product) {
      throw new NotFoundException(`Producto ${uuid} no encontrado`);
    }
    return product;
  }

  /**
   * La tabla del catálogo.
   *
   * Una sola consulta con las agregaciones ya hechas —cuántas variantes, entre
   * qué precios, cuánto queda— en vez del producto con sus relaciones más una
   * consulta de saldo por fila. Con doscientos productos la diferencia es entre
   * un viaje y cuatrocientos.
   *
   * La búsqueda entra también por SKU y por código de barras: en el mostrador
   * se busca tecleando lo que se tiene a mano, y lo que se tiene a mano suele
   * ser la etiqueta.
   */
  async findCatalogProducts(
    scope: TenantScope,
    args: FetchCatalogArgs,
  ): Promise<CatalogProductsPaginated> {
    const { page, take, search, categoryUuid, status, branchUuid, lowStock } =
      args;
    const skip = (page - 1) * take;

    // El filtro se comparte entre la página y el conteo, así que solo puede
    // usar parámetros que las dos consultas referencian. La sucursal queda
    // fuera: entra en el `LEFT JOIN` del saldo, que solo tiene la página.
    const where = `
        p.store_id = ANY($1::bigint[])
    AND p.deleted_at IS NULL
    AND ($2::uuid IS NULL OR c.uuid = $2::uuid)
    AND ($3::text IS NULL OR p.status = $3::product_status)
    AND (
      $4::text IS NULL
      OR p.name ILIKE '%' || $4 || '%'
      OR EXISTS (
        SELECT 1 FROM product_variants v
         WHERE v.product_id = p.id AND v.deleted_at IS NULL
           AND (v.sku ILIKE '%' || $4 || '%'
                OR EXISTS (SELECT 1 FROM product_barcodes b
                            WHERE b.product_variant_id = v.id AND b.barcode = $4))
      )
    )`;

    const whereParams = [
      scope.effectiveStoreIds,
      categoryUuid ?? null,
      status ?? null,
      search?.trim() || null,
    ];

    const rows: Array<Record<string, string | null>> =
      await this.productRepo.query(
        `
      SELECT p.uuid::text        AS uuid,
             p.name              AS name,
             p.status::text      AS status,
             p.product_type::text AS product_type,
             p.created_at        AS created_at,
             c.uuid::text        AS category_uuid,
             c.name              AS category_name,
             br.name             AS brand_name,
             count(v.id)                                   AS variant_count,
             CASE WHEN count(v.id) = 1 THEN min(v.sku) END AS sku,
             coalesce(min(v.base_price), 0)                AS min_price,
             coalesce(max(v.base_price), 0)                AS max_price,
             coalesce(sum(bal.quantity), 0)                AS stock,
             (SELECT count(*) FROM product_barcodes pb
                JOIN product_variants pv2 ON pv2.id = pb.product_variant_id
               WHERE pv2.product_id = p.id)                AS barcode_count
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        LEFT JOIN brands br    ON br.id = p.brand_id
        LEFT JOIN product_variants v
               ON v.product_id = p.id AND v.deleted_at IS NULL
        LEFT JOIN inventory_balances bal
               ON bal.product_variant_id = v.id
              AND ($5::uuid IS NULL OR bal.store_branch_id = (
                    SELECT id FROM store_branches WHERE uuid = $5::uuid
                  ))
       WHERE ${where}
       GROUP BY p.id, c.uuid, c.name, br.name
       ${lowStock ? 'HAVING coalesce(sum(bal.quantity), 0) <= 5' : ''}
       ORDER BY p.name
       LIMIT $6 OFFSET $7
      `,
        [...whereParams, branchUuid ?? null, take, skip],
      );

    // El conteo va sobre productos, no sobre el agrupado: `count(*)` después de
    // un `GROUP BY` devuelve una fila por grupo, no el número de grupos.
    const [count]: Array<{ total: string }> = await this.productRepo.query(
      `
      SELECT count(*) AS total
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
       WHERE ${where}
      `,
      whereParams,
    );

    const total = Number(count.total);
    const lastPage = Math.ceil(total / take) || 1;

    return {
      data: rows.map((row) => ({
        uuid: row.uuid as string,
        name: row.name as string,
        status: row.status as ProductStatus,
        productType: row.product_type as ProductType,
        createdAt: new Date(row.created_at as string),
        categoryUuid: row.category_uuid,
        categoryName: row.category_name,
        brandName: row.brand_name,
        variantCount: Number(row.variant_count),
        sku: row.sku,
        minPrice: Number(row.min_price),
        maxPrice: Number(row.max_price),
        stock: Number(row.stock),
        barcodeCount: Number(row.barcode_count),
      })),
      total,
      currentPage: page,
      prevPage: page - 1 < 1 ? null : page - 1,
      nextPage: page + 1 > lastPage ? null : page + 1,
      lastPage,
    };
  }

  /**
   * La existencia de cada variante de un producto, por sucursal.
   *
   * Por sucursal y no sumada porque es la pregunta real: no "cuántos hay" sino
   * "cuántos hay **dónde**". Con dos sucursales, un total de doce no dice si se
   * puede vender en la que atiende al cliente.
   */
  async findVariantStock(
    scope: TenantScope,
    productUuid: string,
  ): Promise<VariantStockRow[]> {
    const rows: Array<Record<string, string>> = await this.productRepo.query(
      `
      SELECT v.uuid::text  AS variant_uuid,
             b.uuid::text  AS branch_uuid,
             b.name        AS branch_name,
             coalesce(bal.quantity, 0)          AS quantity,
             coalesce(bal.reserved_quantity, 0) AS reserved_quantity
        FROM product_variants v
        JOIN products p        ON p.id = v.product_id
        JOIN store_branches b  ON b.store_id = p.store_id AND b.deleted_at IS NULL
        LEFT JOIN inventory_balances bal
               ON bal.product_variant_id = v.id AND bal.store_branch_id = b.id
       WHERE p.uuid = $1::uuid
         AND p.store_id = ANY($2::bigint[])
         AND v.deleted_at IS NULL
       ORDER BY b.name, v.sku
      `,
      [productUuid, scope.effectiveStoreIds],
    );

    return rows.map((row) => ({
      variantUuid: row.variant_uuid,
      branchUuid: row.branch_uuid,
      branchName: row.branch_name,
      quantity: Number(row.quantity),
      reservedQuantity: Number(row.reserved_quantity),
    }));
  }

  /** Listado simple de categorías del alcance. */
  async findAllCategories(scope: TenantScope): Promise<Category[]> {
    return this.categoryRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      order: { name: 'ASC' },
    });
  }

  /** Listado simple de marcas del alcance. */
  async findAllBrands(scope: TenantScope): Promise<Brand[]> {
    return this.brandRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      order: { name: 'ASC' },
    });
  }

  /** Listado simple de unidades de medida del alcance. */
  async findAllUnits(scope: TenantScope): Promise<Unit[]> {
    return this.unitRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      order: { name: 'ASC' },
    });
  }

  /** Listado simple de impuestos del alcance. */
  async findAllTaxes(scope: TenantScope): Promise<Tax[]> {
    return this.taxRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      order: { name: 'ASC' },
    });
  }

  /** Listado simple de listas de precios del alcance. */
  async findAllPriceLists(scope: TenantScope): Promise<PriceList[]> {
    return this.priceListRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      order: { name: 'ASC' },
    });
  }
}
