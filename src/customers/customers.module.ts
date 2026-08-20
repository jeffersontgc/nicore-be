import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CashRegistersModule } from '../cash-registers/cash-registers.module';
import { ProductsModule } from '../products/products.module';
import { Customer } from './entities/customer.entity';
import { CustomerAddress } from './entities/customer-address.entity';
import { CustomerCreditAccount } from './entities/customer-credit-account.entity';
import { CustomerCreditTransaction } from './entities/customer-credit-transaction.entity';
import { CreditPaymentsService } from './services/credit-payments.service';
import { CustomerCreditService } from './services/customer-credit.service';
import { CustomerViewsService } from './services/customer-views.service';
import { CustomersService } from './services/customers.service';
import { CustomersWriteService } from './services/customers-write.service';
import { CustomersResolver } from './resolvers/customers.resolver';
import { CustomerViewsResolver } from './resolvers/customer-views.resolver';

/**
 * Módulo de clientes: la ficha, sus direcciones y el fiado.
 *
 * Cinco servicios con un reparto claro: `CustomersService` lee por entidad,
 * `CustomersWriteService` escribe la ficha, `CustomerViewsService` arma las
 * pantallas, `CustomerCreditService` mueve el saldo y `CreditPaymentsService`
 * decide de dónde viene el dinero de un abono.
 *
 * Importa la caja porque **el abono en efectivo entra a la gaveta**: es la
 * única cosa que el fiado toca fuera de sí mismo. `CashRegistersModule` no
 * importa nada, así que no hay ciclo por ahí.
 */
@Module({
  imports: [
    CashRegistersModule,
    ProductsModule,
    TypeOrmModule.forFeature([
      Customer,
      CustomerAddress,
      CustomerCreditAccount,
      CustomerCreditTransaction,
    ]),
  ],
  providers: [
    CustomersService,
    CustomersWriteService,
    CustomerViewsService,
    CustomerCreditService,
    CreditPaymentsService,
    CustomersResolver,
    CustomerViewsResolver,
  ],
  // El fiado lo carga la venta dentro de su transacción, de ahí la exportación.
  // `CreditPaymentsService` sale del módulo porque el cobro contra entrega del
  // reparto es un abono: baja el saldo del cliente y entra a la caja por el
  // mismo camino, y una segunda vía daría dos verdades sobre el mismo billete.
  exports: [
    TypeOrmModule,
    CustomersService,
    CustomerCreditService,
    CreditPaymentsService,
  ],
})
export class CustomersModule {}
