import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ExpenseCategory } from './entities/expense-category.entity';
import { ExpenseItem } from './entities/expense-item.entity';
import { ExpensePayment } from './entities/expense-payment.entity';
import { Expense } from './entities/expense.entity';
import { ExpensesResolver } from './resolvers/expenses.resolver';
import { ExpensesService } from './services/expenses.service';

/**
 * Módulo de gastos: categorías de gasto, gastos, sus líneas de detalle
 * y los pagos aplicados.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      ExpenseCategory,
      Expense,
      ExpenseItem,
      ExpensePayment,
    ]),
  ],
  providers: [ExpensesService, ExpensesResolver],
  exports: [TypeOrmModule, ExpensesService],
})
export class ExpensesModule {}
