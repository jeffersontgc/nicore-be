import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Supplier } from './entities/supplier.entity';
import { SupplierContact } from './entities/supplier-contact.entity';
import { SupplierAddress } from './entities/supplier-address.entity';
import { SupplierProduct } from './entities/supplier-product.entity';
import { SupplierCreditAccount } from './entities/supplier-credit-account.entity';
import { SupplierAccountTransaction } from './entities/supplier-account-transaction.entity';
import { SuppliersService } from './services/suppliers.service';
import { SuppliersResolver } from './resolvers/suppliers.resolver';

/** Módulo de proveedores: catálogo, contactos, direcciones y crédito. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Supplier,
      SupplierContact,
      SupplierAddress,
      SupplierProduct,
      SupplierCreditAccount,
      SupplierAccountTransaction,
    ]),
  ],
  providers: [SuppliersService, SuppliersResolver],
  exports: [TypeOrmModule, SuppliersService],
})
export class SuppliersModule {}
