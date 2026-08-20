import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Supplier } from './entities/supplier.entity';
import { SupplierContact } from './entities/supplier-contact.entity';
import { SupplierAddress } from './entities/supplier-address.entity';
import { SupplierProduct } from './entities/supplier-product.entity';
import { SupplierCreditAccount } from './entities/supplier-credit-account.entity';
import { SupplierAccountTransaction } from './entities/supplier-account-transaction.entity';
import { SupplierAccountService } from './services/supplier-account.service';
import { SupplierViewsService } from './services/supplier-views.service';
import { SuppliersService } from './services/suppliers.service';
import { SuppliersWriteService } from './services/suppliers-write.service';
import { SuppliersResolver } from './resolvers/suppliers.resolver';
import { SupplierViewsResolver } from './resolvers/supplier-views.resolver';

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
  providers: [
    SuppliersService,
    SuppliersWriteService,
    SupplierViewsService,
    SupplierAccountService,
    SuppliersResolver,
    SupplierViewsResolver,
  ],
  // `SupplierAccountService` sale del módulo porque la compra tiene que cargar
  // y abonar la cuenta del proveedor dentro de **su** transacción.
  exports: [TypeOrmModule, SuppliersService, SupplierAccountService],
})
export class SuppliersModule {}
