import { Module } from '@nestjs/common';

import { StoresModule } from '../stores/stores.module';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { IrWithholdingsResolver } from './resolvers/ir-withholdings.resolver';
import { IrWithholdingsService } from './services/ir-withholdings.service';
import { IrWithholdingsViewsService } from './services/ir-withholdings-views.service';

/**
 * Retenciones IR en la fuente que hace la tienda (DGI, paso 6a).
 *
 * `PurchasesModule` y `ExpensesModule` importan este módulo para retener
 * dentro de su propia transacción; este **no** importa ninguno de los dos: lee
 * `purchases` y `expenses` por SQL. Así no hay dependencia circular.
 *
 * Importa `StoresModule` (perfil fiscal y numeración `RET-`) y `SuppliersModule`
 * (la cuenta del proveedor, que la retención baja y, al anularse, vuelve a
 * subir).
 */
@Module({
  imports: [StoresModule, SuppliersModule],
  providers: [
    IrWithholdingsService,
    IrWithholdingsViewsService,
    IrWithholdingsResolver,
  ],
  exports: [IrWithholdingsService],
})
export class IrWithholdingsModule {}
