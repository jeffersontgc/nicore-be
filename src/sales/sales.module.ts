import { AuditModule } from '../audit/audit.module';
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
import { AccountingModule } from '../accounting/accounting.module';
import { CashRegistersModule } from '../cash-registers/cash-registers.module';
import { CustomersModule } from '../customers/customers.module';
import { InventoryModule } from '../inventory/inventory.module';
import { StoresModule } from '../stores/stores.module';
import { CheckoutResolver } from './resolvers/checkout.resolver';
import { PaymentMethodsResolver } from './resolvers/payment-methods.resolver';
import { PaymentMethodsWriteService } from './services/payment-methods-write.service';
import { SalesResolver } from './resolvers/sales.resolver';
import { CheckoutService } from './services/checkout.service';
import { SaleReturnsService } from './services/sale-returns.service';
import { SaleReturnViewsService } from './services/sale-return-views.service';
import { SaleReturnsResolver } from './resolvers/sale-returns.resolver';
import { SalesService } from './services/sales.service';
import { InvoiceIssuerService } from './services/invoice-issuer.service';
import { SaleDocumentsService } from './services/sale-documents.service';

/**
 * Módulo de ventas: cotizaciones, órdenes, ventas, renglones,
 * pagos, devoluciones, descuentos, promociones y métodos de pago.
 */
@Module({
  imports: [
    // Tocar una forma de cobro deja rastro.
    AuditModule,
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
    // Aquí sí se importan los módulos y no solo sus entidades: lo que hace
    // falta son los **servicios**, porque el cobro los llama con su propio
    // `EntityManager` para que todo caiga en la misma transacción. Ninguno de
    // los cuatro importa ventas, así que no hay ciclo.
    StoresModule,
    InventoryModule,
    CustomersModule,
    CashRegistersModule,
    // Anular una venta contabilizada escribe su asiento contrario en la misma
    // transacción. Accounting no importa ventas, así que no hay ciclo.
    AccountingModule,
  ],
  providers: [
    PaymentMethodsWriteService,
    PaymentMethodsResolver,
    SalesService,
    CheckoutService,
    InvoiceIssuerService,
    SaleDocumentsService,
    SaleReturnsService,
    SaleReturnViewsService,
    SalesResolver,
    CheckoutResolver,
    SaleReturnsResolver,
  ],
  exports: [TypeOrmModule, SalesService, CheckoutService, SaleReturnsService],
})
export class SalesModule {}
