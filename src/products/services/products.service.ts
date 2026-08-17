import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchPosCatalogArgs } from '../dto/fetch-pos-catalog.args';
import { FetchProductsArgs } from '../dto/fetch-products.args';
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
   */
  async findOne(scope: TenantScope, uuid: string): Promise<Product> {
    const product = await this.productRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: { category: true, brand: true, variants: true },
    });
    if (!product) {
      throw new NotFoundException(`Producto ${uuid} no encontrado`);
    }
    return product;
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
