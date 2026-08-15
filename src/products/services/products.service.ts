import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchProductsArgs } from '../dto/fetch-products.args';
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
