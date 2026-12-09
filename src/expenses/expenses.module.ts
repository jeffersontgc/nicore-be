import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CashRegistersModule } from '../cash-registers/cash-registers.module';
import { IrWithholdingsModule } from '../ir-withholdings/ir-withholdings.module';
import { StoresModule } from '../stores/stores.module';
import { ExpenseCategory } from './entities/expense-category.entity';
import { ExpenseItemTax } from './entities/expense-item-tax.entity';
import { ExpenseItem } from './entities/expense-item.entity';
import { ExpensePayment } from './entities/expense-payment.entity';
import { Expense } from './entities/expense.entity';
import { ExpensesResolver } from './resolvers/expenses.resolver';
import { ExpenseViewsResolver } from './resolvers/expense-views.resolver';
import { ExpensesService } from './services/expenses.service';
import { ExpensesWriteService } from './services/expenses-write.service';
import { ExpenseViewsService } from './services/expense-views.service';

/**
 * Módulo de gastos: categorías, gastos, sus líneas y los pagos aplicados.
 *
 * Tres servicios: `ExpensesService` lee por entidad, `ExpensesWriteService`
 * maneja el ciclo —apuntar, aprobar, pagar, cancelar— y `ExpenseViewsService`
 * arma las pantallas.
 *
 * Importa dos módulos, y son las dos únicas cosas que un gasto toca fuera de sí
 * mismo: la numeración de documentos y **la caja**, porque pagar en efectivo
 * saca plata de la gaveta. Sin ese movimiento, el arqueo de la noche sale corto
 * y nadie sabe por qué.
 */
@Module({
  imports: [
    StoresModule,
    CashRegistersModule,
    IrWithholdingsModule,
    TypeOrmModule.forFeature([
      ExpenseCategory,
      Expense,
      ExpenseItem,
      ExpenseItemTax,
      ExpensePayment,
    ]),
  ],
  providers: [
    ExpensesService,
    ExpensesWriteService,
    ExpenseViewsService,
    ExpensesResolver,
    ExpenseViewsResolver,
  ],
  exports: [TypeOrmModule, ExpensesService],
})
export class ExpensesModule {}
