import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
import { FetchProductsArgs } from '../dto/fetch-products.args';
import { Brand } from '../entities/brand.entity';
import { Category } from '../entities/category.entity';
import { PriceList } from '../entities/price-list.entity';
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
  ) {}

  /** Listado paginado de productos con búsqueda y filtros opcionales. */
  async findAll(args: FetchProductsArgs) {
    const { page, take, search, categoryUuid, brandUuid, status } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<Product> = {};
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

  /** Obtiene un producto por su uuid con sus relaciones directas. */
  async findOne(uuid: string): Promise<Product> {
    const product = await this.productRepo.findOne({
      where: { uuid },
      relations: { category: true, brand: true, variants: true },
    });
    if (!product) {
      throw new NotFoundException(`Producto ${uuid} no encontrado`);
    }
    return product;
  }

  /** Listado simple de categorías (filtrable por tienda). */
  async findAllCategories(storeUuid?: string): Promise<Category[]> {
    return this.categoryRepo.find({
      where: storeUuid ? { store: { uuid: storeUuid } } : {},
      order: { name: 'ASC' },
    });
  }

  /** Listado simple de marcas (filtrable por tienda). */
  async findAllBrands(storeUuid?: string): Promise<Brand[]> {
    return this.brandRepo.find({
      where: storeUuid ? { store: { uuid: storeUuid } } : {},
      order: { name: 'ASC' },
    });
  }

  /** Listado simple de unidades de medida (filtrable por tienda). */
  async findAllUnits(storeUuid?: string): Promise<Unit[]> {
    return this.unitRepo.find({
      where: storeUuid ? { store: { uuid: storeUuid } } : {},
      order: { name: 'ASC' },
    });
  }

  /** Listado simple de impuestos (filtrable por tienda). */
  async findAllTaxes(storeUuid?: string): Promise<Tax[]> {
    return this.taxRepo.find({
      where: storeUuid ? { store: { uuid: storeUuid } } : {},
      order: { name: 'ASC' },
    });
  }

  /** Listado simple de listas de precios (filtrable por tienda). */
  async findAllPriceLists(storeUuid?: string): Promise<PriceList[]> {
    return this.priceListRepo.find({
      where: storeUuid ? { store: { uuid: storeUuid } } : {},
      order: { name: 'ASC' },
    });
  }
}
