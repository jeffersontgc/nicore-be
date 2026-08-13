import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchExpensesArgs } from '../dto/fetch-expenses.args';
import { ExpenseCategory } from '../entities/expense-category.entity';
import { Expense } from '../entities/expense.entity';
import { ExpensesPaginated } from '../models/expenses';
import { ExpensesService } from '../services/expenses.service';

/**
 * Resolver de gastos.
 * Solo queries de lectura; el identificador público siempre es uuid.
 *
 * Todas las consultas van acotadas por TenantScope: el `storeUuid` que envía
 * el cliente sirve para filtrar, pero es TenantGuard quien verifica que esa
 * tienda le pertenezca antes de que la consulta llegue al servicio.
 */
@Resolver(() => Expense)
@UseGuards(GqlAuthGuard, TenantGuard)
export class ExpensesResolver {
  constructor(private readonly expensesService: ExpensesService) {}

  /** Listado paginado de gastos. */
  @Query(() => ExpensesPaginated, { name: 'expenses' })
  expenses(
    @Tenant() scope: TenantScope,
    @Args() args: FetchExpensesArgs,
  ): Promise<ExpensesPaginated> {
    return this.expensesService.findAll(scope, args);
  }

  /** Obtiene un gasto por uuid. */
  @Query(() => Expense, { name: 'expense' })
  expense(
    @Tenant() scope: TenantScope,
    @Args('uuid') uuid: string,
  ): Promise<Expense> {
    return this.expensesService.findOne(scope, uuid);
  }

  /**
   * Listado de categorías de gasto.
   *
   * `storeUuid` sigue declarado porque es el argumento que TenantGuard lee para
   * acotar el alcance a una tienda concreta; el cuerpo ya no lo usa.
   */
  @Query(() => [ExpenseCategory], { name: 'expenseCategories' })
  expenseCategories(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { nullable: true }) _storeUuid?: string,
  ): Promise<ExpenseCategory[]> {
    return this.expensesService.findAllCategories(scope);
  }
}
