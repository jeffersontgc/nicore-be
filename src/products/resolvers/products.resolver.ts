import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchCatalogArgs } from '../dto/fetch-catalog.args';
import { FetchPosCatalogArgs } from '../dto/fetch-pos-catalog.args';
import { FetchProductsArgs } from '../dto/fetch-products.args';
import { Brand } from '../entities/brand.entity';
import { Category } from '../entities/category.entity';
import { PriceList } from '../entities/price-list.entity';
import { ProductVariant } from '../entities/product-variant.entity';
import { Product } from '../entities/product.entity';
import { Tax } from '../entities/tax.entity';
import { Unit } from '../entities/unit.entity';
import { CatalogProductsPaginated, VariantStockRow } from '../models/catalog';
import { PosCatalogPaginated } from '../models/pos-catalog';
import { ProductsPaginated } from '../models/products';
import { ProductsService } from '../services/products.service';

/**
 * Resolver del catálogo de productos.
 * Solo queries de lectura; el identificador público siempre es uuid.
 *
 * Todas las consultas van acotadas por TenantScope: el `storeUuid` que envía
 * el cliente sirve para filtrar, pero es TenantGuard quien verifica que esa
 * tienda le pertenezca antes de que la consulta llegue al servicio.
 */
@Resolver(() => Product)
@UseGuards(GqlAuthGuard, TenantGuard)
export class ProductsResolver {
  constructor(private readonly productsService: ProductsService) {}

  /** Listado paginado de productos. */
  @Query(() => ProductsPaginated, { name: 'products' })
  products(
    @Tenant() scope: TenantScope,
    @Args() args: FetchProductsArgs,
  ): Promise<ProductsPaginated> {
    return this.productsService.findAll(scope, args);
  }

  /**
   * La rejilla del punto de venta: variantes con precio y existencia.
   *
   * Aparte de `products` porque responde otra pregunta. Aquella lista productos
   * para administrarlos; esta lista **lo que se puede vender ahora mismo en
   * esta sucursal**, que es una variante con su saldo.
   */
  @Query(() => PosCatalogPaginated, { name: 'posCatalog' })
  posCatalog(
    @Tenant() scope: TenantScope,
    @Args() args: FetchPosCatalogArgs,
  ): Promise<PosCatalogPaginated> {
    return this.productsService.findPosCatalog(scope, args);
  }

  /** Obtiene un producto por uuid. */
  @Query(() => Product, { name: 'product' })
  product(
    @Tenant() scope: TenantScope,
    @Args('uuid') uuid: string,
  ): Promise<Product> {
    return this.productsService.findOne(scope, uuid);
  }

  /**
   * Resuelve un código de barras a su variante. Es la consulta del escaneo:
   * el lector se comporta como un teclado, así que aquí llega la cadena tal
   * cual la escribió, sin nada especial del lado del servidor.
   */
  @Query(() => ProductVariant, { name: 'variantByBarcode' })
  variantByBarcode(
    @Tenant() scope: TenantScope,
    @Args('barcode') barcode: string,
  ): Promise<ProductVariant> {
    return this.productsService.findVariantByBarcode(scope, barcode);
  }

  /**
   * Listado de categorías.
   *
   * `storeUuid` es opcional pero es lo que lee `TenantGuard` para acotar el
   * alcance a una tienda concreta. Sin él la consulta devuelve las de todas las
   * tiendas de la membresía, que en una cuenta con dos negocios mezcla dos
   * catálogos en el mismo desplegable.
   */
  @Query(() => [Category], { name: 'categories' })
  categories(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<Category[]> {
    return this.productsService.findAllCategories(scope);
  }

  /** Listado de marcas. */
  @Query(() => [Brand], { name: 'brands' })
  brands(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<Brand[]> {
    return this.productsService.findAllBrands(scope);
  }

  /** Listado de unidades de medida. */
  @Query(() => [Unit], { name: 'units' })
  units(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<Unit[]> {
    return this.productsService.findAllUnits(scope);
  }

  /** Listado de impuestos. */
  @Query(() => [Tax], { name: 'taxes' })
  taxes(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<Tax[]> {
    return this.productsService.findAllTaxes(scope);
  }

  /** Listado de listas de precios. */
  @Query(() => [PriceList], { name: 'priceLists' })
  priceLists(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<PriceList[]> {
    return this.productsService.findAllPriceLists(scope);
  }

  /**
   * La tabla del catálogo: producto, variantes, rango de precio y existencia.
   *
   * Aparte de `products` porque responde otra pregunta. Aquella devuelve la
   * entidad con sus relaciones; esta devuelve **una fila lista para pintar**,
   * con las agregaciones resueltas en la base.
   */
  @Query(() => CatalogProductsPaginated, { name: 'catalogProducts' })
  catalogProducts(
    @Tenant() scope: TenantScope,
    @Args() args: FetchCatalogArgs,
  ): Promise<CatalogProductsPaginated> {
    return this.productsService.findCatalogProducts(scope, args);
  }

  /** Existencia de cada variante del producto, sucursal por sucursal. */
  @Query(() => [VariantStockRow], { name: 'variantStock' })
  variantStock(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('productUuid', { type: () => String }) productUuid: string,
  ): Promise<VariantStockRow[]> {
    return this.productsService.findVariantStock(scope, productUuid);
  }
}
