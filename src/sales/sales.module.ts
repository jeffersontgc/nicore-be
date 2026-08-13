import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentMethod } from './entities/payment-method.entity';
import { Promotion } from './entities/promotion.entity';
import { PromotionCategory } from './entities/promotion-category.entity';
import { PromotionProduct } from './entities/promotion-product.entity';
import { Sale } from './entities/sale.entity';
import { SaleDiscount } from './entities/sale-discount.entity';
import { SaleItem } from './entities/sale-item.entity';
import { SaleItemDiscount } from './entities/sale-item-discount.entity';
import { SaleItemTax } from './entities/sale-item-tax.entity';
import { SalePayment } from './entities/sale-payment.entity';
import { SaleReturn } from './entities/sale-return.entity';
import { SaleReturnItem } from './entities/sale-return-item.entity';
import { SaleReturnPayment } from './entities/sale-return-payment.entity';
import { SaleSeller } from './entities/sale-seller.entity';
import { SaleStatusHistory } from './entities/sale-status-history.entity';
import { SalesOrder } from './entities/sales-order.entity';
import { SalesOrderItem } from './entities/sales-order-item.entity';
import { SalesQuote } from './entities/sales-quote.entity';
import { SalesQuoteItem } from './entities/sales-quote-item.entity';
import { SalesResolver } from './resolvers/sales.resolver';
import { SalesService } from './services/sales.service';

/**
 * Módulo de ventas: cotizaciones, órdenes, ventas, renglones,
 * pagos, devoluciones, descuentos, promociones y métodos de pago.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      PaymentMethod,
      SalesQuote,
      SalesQuoteItem,
      SalesOrder,
      SalesOrderItem,
      Sale,
      SaleItem,
      SaleItemTax,
      SaleItemDiscount,
      SaleDiscount,
      SalePayment,
      SaleSeller,
      SaleStatusHistory,
      SaleReturn,
      SaleReturnItem,
      SaleReturnPayment,
      Promotion,
      PromotionProduct,
      PromotionCategory,
    ]),
  ],
  providers: [SalesService, SalesResolver],
  exports: [TypeOrmModule, SalesService],
})
export class SalesModule {}
