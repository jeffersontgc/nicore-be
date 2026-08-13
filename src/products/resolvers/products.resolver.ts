import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { FetchProductsArgs } from '../dto/fetch-products.args';
import { Brand } from '../entities/brand.entity';
import { Category } from '../entities/category.entity';
import { PriceList } from '../entities/price-list.entity';
import { Product } from '../entities/product.entity';
import { Tax } from '../entities/tax.entity';
import { Unit } from '../entities/unit.entity';
import { ProductsPaginated } from '../models/products';
import { ProductsService } from '../services/products.service';

/**
 * Resolver del catálogo de productos.
 * Solo queries de lectura; el identificador público siempre es uuid.
 */
@Resolver(() => Product)
export class ProductsResolver {
  constructor(private readonly productsService: ProductsService) {}

  /** Listado paginado de productos. */
  @UseGuards(GqlAuthGuard)
  @Query(() => ProductsPaginated, { name: 'products' })
  products(@Args() args: FetchProductsArgs): Promise<ProductsPaginated> {
    return this.productsService.findAll(args);
  }

  /** Obtiene un producto por uuid. */
  @UseGuards(GqlAuthGuard)
  @Query(() => Product, { name: 'product' })
  product(@Args('uuid') uuid: string): Promise<Product> {
    return this.productsService.findOne(uuid);
  }

  /** Listado de categorías (opcionalmente por tienda). */
  @UseGuards(GqlAuthGuard)
  @Query(() => [Category], { name: 'categories' })
  categories(
    @Args('storeUuid', { nullable: true }) storeUuid?: string,
  ): Promise<Category[]> {
    return this.productsService.findAllCategories(storeUuid);
  }

  /** Listado de marcas (opcionalmente por tienda). */
  @UseGuards(GqlAuthGuard)
  @Query(() => [Brand], { name: 'brands' })
  brands(
    @Args('storeUuid', { nullable: true }) storeUuid?: string,
  ): Promise<Brand[]> {
    return this.productsService.findAllBrands(storeUuid);
  }

  /** Listado de unidades de medida (opcionalmente por tienda). */
  @UseGuards(GqlAuthGuard)
  @Query(() => [Unit], { name: 'units' })
  units(
    @Args('storeUuid', { nullable: true }) storeUuid?: string,
  ): Promise<Unit[]> {
    return this.productsService.findAllUnits(storeUuid);
  }

  /** Listado de impuestos (opcionalmente por tienda). */
  @UseGuards(GqlAuthGuard)
  @Query(() => [Tax], { name: 'taxes' })
  taxes(
    @Args('storeUuid', { nullable: true }) storeUuid?: string,
  ): Promise<Tax[]> {
    return this.productsService.findAllTaxes(storeUuid);
  }

  /** Listado de listas de precios (opcionalmente por tienda). */
  @UseGuards(GqlAuthGuard)
  @Query(() => [PriceList], { name: 'priceLists' })
  priceLists(
    @Args('storeUuid', { nullable: true }) storeUuid?: string,
  ): Promise<PriceList[]> {
    return this.productsService.findAllPriceLists(storeUuid);
  }
}
