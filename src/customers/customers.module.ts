import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Customer } from './entities/customer.entity';
import { CustomerAddress } from './entities/customer-address.entity';
import { CustomerCreditAccount } from './entities/customer-credit-account.entity';
import { CustomerCreditTransaction } from './entities/customer-credit-transaction.entity';
import { CustomerCreditService } from './services/customer-credit.service';
import { CustomersService } from './services/customers.service';
import { CustomersResolver } from './resolvers/customers.resolver';

/** Módulo de clientes: clientes, direcciones y cuentas de crédito. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Customer,
      CustomerAddress,
      CustomerCreditAccount,
      CustomerCreditTransaction,
    ]),
  ],
  providers: [CustomersService, CustomerCreditService, CustomersResolver],
  // El fiado lo carga la venta dentro de su transacción, de ahí la exportación.
  exports: [TypeOrmModule, CustomersService, CustomerCreditService],
})
export class CustomersModule {}
