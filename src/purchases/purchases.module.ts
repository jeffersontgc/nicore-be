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

/**
 * Módulo de compras: órdenes de compra, recepciones de mercadería, compras
 * (facturas de proveedor), pagos a proveedores y devoluciones de compra.
 */
@Module({
  imports: [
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
  providers: [PurchasesService, PurchasesResolver],
  exports: [TypeOrmModule, PurchasesService],
})
export class PurchasesModule {}
