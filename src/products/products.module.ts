import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Brand } from './entities/brand.entity';
import { Category } from './entities/category.entity';
import { PriceList } from './entities/price-list.entity';
import { PriceListItem } from './entities/price-list-item.entity';
import { Product } from './entities/product.entity';
import { ProductBarcode } from './entities/product-barcode.entity';
import { ProductCostHistory } from './entities/product-cost-history.entity';
import { ProductPriceHistory } from './entities/product-price-history.entity';
import { ProductVariant } from './entities/product-variant.entity';
import { ProductVariantTax } from './entities/product-variant-tax.entity';
import { Tax } from './entities/tax.entity';
import { Unit } from './entities/unit.entity';
import { ProductsResolver } from './resolvers/products.resolver';
import { ProductsService } from './services/products.service';

/**
 * Módulo del catálogo de productos: categorías, marcas, unidades,
 * productos, variantes, listas de precios, impuestos e historiales
 * de precio y costo.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Category,
      Brand,
      Unit,
      Product,
      ProductVariant,
      ProductBarcode,
      PriceList,
      PriceListItem,
      Tax,
      ProductVariantTax,
      ProductPriceHistory,
      ProductCostHistory,
    ]),
  ],
  providers: [ProductsService, ProductsResolver],
  exports: [TypeOrmModule, ProductsService],
})
export class ProductsModule {}
