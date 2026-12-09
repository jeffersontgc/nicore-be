import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { SuccessResponse } from '../../utils/models/success';
import {
  FetchExpensesViewArgs,
  FetchExpenseSummaryArgs,
} from '../dto/fetch-expense-views.args';
import {
  CreateExpenseInput,
  ExpenseCategoryInput,
  PayExpenseInput,
  UpdateExpenseInput,
} from '../dto/expense.input';
import {
  ExpenseCategoryRow,
  ExpenseDetail,
  ExpenseSummary,
  ExpensesView,
} from '../models/expense-views';
import { ExpenseViewsService } from '../services/expense-views.service';
import { ExpensesWriteService } from '../services/expenses-write.service';

/**
 * Las pantallas de gastos.
 *
 * **Apuntar el gasto lo hace cualquiera de la tienda.** El recibo llega al
 * mostrador y quien lo recibe es quien lo tiene delante; hacerlo esperar al
 * dueño termina con el papel en un cajón y el gasto sin registrar.
 *
 * **Aprobar, pagar y cancelar son del dueño.** Las tres mueven plata o la
 * autorizan, y son el único control que tiene sobre lo que se gasta. Es la
 * diferencia que da sentido al borrador: sin ella, aprobar sería un paso
 * decorativo.
 *
 * Las categorías también son suyas: son el eje del reporte del mes, y que cada
 * uno invente la suya lo convierte en una lista de sinónimos.
 */
@Resolver()
@UseGuards(GqlAuthGuard, TenantGuard)
export class ExpenseViewsResolver {
  constructor(
    private readonly views: ExpenseViewsService,
    private readonly write: ExpensesWriteService,
  ) {}

  // ─── Lectura ──────────────────────────────────────────────────────────────

  /** La lista de gastos, con todos sus filtros. */
  @Query(() => ExpensesView, { name: 'expensesView' })
  expensesView(
    @Tenant() scope: TenantScope,
    @Args() args: FetchExpensesViewArgs,
  ): Promise<ExpensesView> {
    return this.views.findAll(scope, args);
  }

  /**
   * La ficha: líneas, pagos y qué se puede hacer con el gasto.
   *
   * El `storeUuid` no lo lee este método —lo lee `TenantGuard` de los
   * argumentos—, pero tiene que estar declarado: un argumento que el esquema no
   * conoce se rechaza con un 400 antes de llegar al guard.
   */
  @Query(() => ExpenseDetail, { name: 'expenseDetail' })
  expenseDetail(
    @Tenant() scope: TenantScope,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<ExpenseDetail> {
    return this.views.findOne(scope, uuid);
  }

  /** En qué se va la plata, con el periodo anterior para comparar. */
  @Query(() => ExpenseSummary, { name: 'expenseSummary' })
  expenseSummary(
    @Tenant() scope: TenantScope,
    @Args() args: FetchExpenseSummaryArgs,
  ): Promise<ExpenseSummary> {
    return this.views.findSummary(scope, args);
  }

  /** Las categorías, con lo que se lleva cada una. */
  @Query(() => [ExpenseCategoryRow], { name: 'expenseCategoriesView' })
  expenseCategoriesView(
    @Tenant() scope: TenantScope,
    @Args('includeInactive', { type: () => Boolean, nullable: true })
    includeInactive?: boolean,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<ExpenseCategoryRow[]> {
    return this.views.findCategories(scope, includeInactive ?? false);
  }

  // ─── Escritura ────────────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  createExpense(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CreateExpenseInput,
  ): Promise<SuccessResponse> {
    return this.write.create(scope, Number(user.id), input);
  }

  @Mutation(() => SuccessResponse)
  updateExpense(
    @Tenant() scope: TenantScope,
    @Args('input') input: UpdateExpenseInput,
  ): Promise<SuccessResponse> {
    return this.write.update(scope, input);
  }

  /** El visto bueno del dueño. Desde aquí el gasto ya cuenta. */
  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  approveExpense(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.write.approve(scope, Number(user.id), uuid);
  }

  /** Pagar, entero o en parte. En efectivo sale de la caja abierta. */
  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  payExpense(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: PayExpenseInput,
  ): Promise<SuccessResponse> {
    return this.write.pay(scope, Number(user.id), input);
  }

  /** Cancelar. Solo sin pagos aplicados, y con motivo. */
  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  cancelExpense(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('reason', { type: () => String }) reason: string,
  ): Promise<SuccessResponse> {
    return this.write.cancel(scope, Number(user.id), uuid, reason);
  }

  /** Crea o corrige una categoría. */
  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  saveExpenseCategory(
    @Tenant() scope: TenantScope,
    @Args('input') input: ExpenseCategoryInput,
  ): Promise<SuccessResponse> {
    return this.write.saveCategory(scope, input);
  }
}
