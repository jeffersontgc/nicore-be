import { AuditModule } from '../audit/audit.module';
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
import { InventoryModule } from '../inventory/inventory.module';
import { StoresModule } from '../stores/stores.module';
import { CatalogWriteResolver } from './resolvers/catalog-write.resolver';
import { ProductsResolver } from './resolvers/products.resolver';
import { CatalogMaintenanceService } from './services/catalog-maintenance.service';
import { CatalogSetupService } from './services/catalog-setup.service';
import { ProductsService } from './services/products.service';
import { ProductsWriteService } from './services/products-write.service';

/**
 * Módulo del catálogo de productos: categorías, marcas, unidades,
 * productos, variantes, listas de precios, impuestos e historiales
 * de precio y costo.
 *
 * La lectura y la escritura van en servicios distintos —`ProductsService` y
 * `ProductsWriteService`— porque hacen lo contrario, y las listas de apoyo en
 * un tercero: mezclarlos produce el servicio de mil líneas donde una consulta
 * de listado convive con la transacción que mueve inventario.
 *
 * `InventoryModule` entra porque el alta de un producto puede traer existencia
 * inicial, y esa mercadería tiene que asentarse por el libro de inventario y no
 * escribiendo el saldo a mano.
 */
@Module({
  imports: [
    // Tocar un impuesto o una lista de precios deja rastro.
    AuditModule,
    InventoryModule,
    // Por la numeración: la carga inicial de existencia deja su documento de
    // ajuste, y ese documento lleva número de serie como cualquier otro.
    StoresModule,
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
  providers: [
    ProductsService,
    ProductsWriteService,
    CatalogSetupService,
    CatalogMaintenanceService,
    ProductsResolver,
    CatalogWriteResolver,
  ],
  exports: [TypeOrmModule, ProductsService],
})
export class ProductsModule {}
