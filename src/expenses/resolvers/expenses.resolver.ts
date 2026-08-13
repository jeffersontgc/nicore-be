import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { FetchExpensesArgs } from '../dto/fetch-expenses.args';
import { ExpenseCategory } from '../entities/expense-category.entity';
import { Expense } from '../entities/expense.entity';
import { ExpensesPaginated } from '../models/expenses';
import { ExpensesService } from '../services/expenses.service';

/**
 * Resolver de gastos.
 * Solo queries de lectura; el identificador público siempre es uuid.
 */
@Resolver(() => Expense)
export class ExpensesResolver {
  constructor(private readonly expensesService: ExpensesService) {}

  /** Listado paginado de gastos. */
  @UseGuards(GqlAuthGuard)
  @Query(() => ExpensesPaginated, { name: 'expenses' })
  expenses(@Args() args: FetchExpensesArgs): Promise<ExpensesPaginated> {
    return this.expensesService.findAll(args);
  }

  /** Obtiene un gasto por uuid. */
  @UseGuards(GqlAuthGuard)
  @Query(() => Expense, { name: 'expense' })
  expense(@Args('uuid') uuid: string): Promise<Expense> {
    return this.expensesService.findOne(uuid);
  }

  /** Listado de categorías de gasto (opcionalmente por tienda). */
  @UseGuards(GqlAuthGuard)
  @Query(() => [ExpenseCategory], { name: 'expenseCategories' })
  expenseCategories(
    @Args('storeUuid', { nullable: true }) storeUuid?: string,
  ): Promise<ExpenseCategory[]> {
    return this.expensesService.findAllCategories(storeUuid);
  }
}
