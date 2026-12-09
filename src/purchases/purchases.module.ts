import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PurchaseItem } from './entities/purchase-item.entity';
import { PurchaseItemTax } from './entities/purchase-item-tax.entity';
import { PurchaseOrder } from './entities/purchase-order.entity';
import { PurchaseOrderItem } from './entities/purchase-order-item.entity';
import { PurchasePayment } from './entities/purchase-payment.entity';
import { PurchaseReceipt } from './entities/purchase-receipt.entity';
import { PurchaseReceiptItem } from './entities/purchase-receipt-item.entity';
import { PurchaseReturn } from './entities/purchase-return.entity';
import { PurchaseReturnItem } from './entities/purchase-return-item.entity';
import { Purchase } from './entities/purchase.entity';
import { PurchasesResolver } from './resolvers/purchases.resolver';
import { PurchasesService } from './services/purchases.service';
import { CashRegistersModule } from '../cash-registers/cash-registers.module';
import { InventoryModule } from '../inventory/inventory.module';
import { IrWithholdingsModule } from '../ir-withholdings/ir-withholdings.module';
import { ProductsModule } from '../products/products.module';
import { StoresModule } from '../stores/stores.module';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { PurchaseViewsResolver } from './resolvers/purchase-views.resolver';
import { PurchaseBillingService } from './services/purchase-billing.service';
import { PurchaseContextService } from './services/purchase-context.service';
import { PurchaseOrdersService } from './services/purchase-orders.service';
import { PurchaseViewsService } from './services/purchase-views.service';

/**
 * Módulo de compras: órdenes de compra, recepciones de mercadería, compras
 * (facturas de proveedor), pagos a proveedores y devoluciones de compra.
 *
 * Cuatro servicios, uno por responsabilidad: `PurchaseOrdersService` mueve
 * mercadería —pedido y recepción—, `PurchaseBillingService` mueve dinero
 * —factura, pago y devolución—, `PurchaseViewsService` lee y
 * `PurchaseContextService` resuelve lo que los tres necesitan igual.
 *
 * Los cuatro módulos importados son las cuatro cosas que una compra toca fuera
 * de sí misma: el inventario donde entra la mercadería, la cuenta del proveedor
 * donde queda la deuda, la caja de donde sale el efectivo y la numeración de
 * los documentos.
 */
@Module({
  imports: [
    InventoryModule,
    IrWithholdingsModule,
    SuppliersModule,
    CashRegistersModule,
    StoresModule,
    ProductsModule,
    TypeOrmModule.forFeature([
      PurchaseOrder,
      PurchaseOrderItem,
      PurchaseReceipt,
      PurchaseReceiptItem,
      Purchase,
      PurchaseItem,
      PurchaseItemTax,
      PurchasePayment,
      PurchaseReturn,
      PurchaseReturnItem,
    ]),
  ],
  providers: [
    PurchasesService,
    PurchaseContextService,
    PurchaseOrdersService,
    PurchaseBillingService,
    PurchaseViewsService,
    PurchasesResolver,
    PurchaseViewsResolver,
  ],
  exports: [TypeOrmModule, PurchasesService],
})
export class PurchasesModule {}
