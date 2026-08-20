import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { SuccessResponse } from '../../utils/models/success';
import {
  BankTransactionInput,
  FinancialAccountInput,
  JournalEntryInput,
  SaveAccountInput,
  StartReconciliationInput,
} from '../dto/accounting.input';
import {
  FetchBankTransactionsArgs,
  FetchJournalArgs,
  FetchLedgerArgs,
  FetchPendingArgs,
  FetchStatementArgs,
} from '../dto/fetch-accounting-views.args';
import {
  AccountingOverview,
  AccountRow,
  BalanceSheet,
  BankTransactionsView,
  FinancialAccountRow,
  IncomeStatement,
  JournalEntryRow,
  JournalView,
  LedgerView,
  MappingRow,
  PendingSourceRow,
  PeriodRow,
  PostingOutcome,
  ReconciliationRow,
  TrialBalance,
} from '../models/accounting-views';
import { AccountingSetupService } from '../services/accounting-setup.service';
import { AccountingViewsService } from '../services/accounting-views.service';
import { AccountingWriteService } from '../services/accounting-write.service';
import { PostingService } from '../services/posting.service';

/**
 * Las pantallas de contabilidad.
 *
 * **Toda la lectura lleva `StoreOwnerGuard`, no solo la escritura.** Es la
 * excepción a la regla del resto de los módulos, y es a propósito: un vendedor
 * necesita ver el catálogo y el inventario para atender, pero el estado de
 * resultados dice cuánto gana el negocio y cuánto se lleva cada gasto. Eso no
 * es información que el mostrador necesite para trabajar, y enseñarla a todo
 * el personal es una decisión que el dueño no tomó.
 *
 * La escritura está separada en tres servicios por lo que hace cada uno:
 * `AccountingSetupService` arma y cierra, `PostingService` contabiliza la
 * operación, `AccountingWriteService` escribe lo que va a mano.
 */
@Resolver()
@UseGuards(GqlAuthGuard, TenantGuard, StoreOwnerGuard)
export class AccountingViewsResolver {
  constructor(
    private readonly views: AccountingViewsService,
    private readonly setup: AccountingSetupService,
    private readonly posting: PostingService,
    private readonly write: AccountingWriteService,
  ) {}

  // ─── Lectura ────────────────────────────────────────────────────────────────

  /** Si está activa, en qué período, si está al día y si cuadra. */
  @Query(() => AccountingOverview, { name: 'accountingOverview' })
  overview(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    storeUuid?: string,
  ): Promise<AccountingOverview> {
    return this.views.overview(scope, storeUuid);
  }

  /** Lo que falta contabilizar, por origen. */
  @Query(() => [PendingSourceRow], { name: 'accountingPending' })
  pending(
    @Tenant() scope: TenantScope,
    @Args() args: FetchPendingArgs,
  ): Promise<PendingSourceRow[]> {
    return this.views.pending(scope, args);
  }

  /** El libro diario con sus once filtros. */
  @Query(() => JournalView, { name: 'journalView' })
  journal(
    @Tenant() scope: TenantScope,
    @Args() args: FetchJournalArgs,
  ): Promise<JournalView> {
    return this.views.journal(scope, args);
  }

  /** Un asiento con sus líneas. */
  @Query(() => JournalEntryRow, { name: 'journalEntryDetail' })
  entry(
    @Tenant() scope: TenantScope,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<JournalEntryRow> {
    return this.views.entry(scope, uuid);
  }

  /** El mayor de una cuenta, con el saldo corriendo. */
  @Query(() => LedgerView, { name: 'ledgerView' })
  ledger(
    @Tenant() scope: TenantScope,
    @Args() args: FetchLedgerArgs,
  ): Promise<LedgerView> {
    return this.views.ledger(scope, args);
  }

  /** El balance de comprobación: la respuesta a "¿cuadra?". */
  @Query(() => TrialBalance, { name: 'trialBalance' })
  trialBalance(
    @Tenant() scope: TenantScope,
    @Args() args: FetchStatementArgs,
  ): Promise<TrialBalance> {
    return this.views.trialBalance(scope, args);
  }

  /** El estado de resultados, con el rango anterior para comparar. */
  @Query(() => IncomeStatement, { name: 'incomeStatement' })
  incomeStatement(
    @Tenant() scope: TenantScope,
    @Args() args: FetchStatementArgs,
  ): Promise<IncomeStatement> {
    return this.views.incomeStatement(scope, args);
  }

  /** El balance general a una fecha. */
  @Query(() => BalanceSheet, { name: 'balanceSheet' })
  balanceSheet(
    @Tenant() scope: TenantScope,
    @Args() args: FetchStatementArgs,
  ): Promise<BalanceSheet> {
    return this.views.balanceSheet(scope, args);
  }

  /** El plan de cuentas con el saldo de cada una. */
  @Query(() => [AccountRow], { name: 'chartOfAccounts' })
  chartOfAccounts(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    storeUuid?: string,
    @Args('search', { type: () => String, nullable: true }) search?: string,
    @Args('includeInactive', { type: () => Boolean, nullable: true })
    includeInactive?: boolean,
  ): Promise<AccountRow[]> {
    return this.views.accounts(scope, storeUuid, search, includeInactive);
  }

  /** Los enlaces entre la operación y el plan de cuentas. */
  @Query(() => [MappingRow], { name: 'accountingMappings' })
  mappings(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    storeUuid?: string,
  ): Promise<MappingRow[]> {
    return this.views.mappings(scope, storeUuid);
  }

  /** Los períodos, con lo que se puede hacer en cada uno. */
  @Query(() => [PeriodRow], { name: 'accountingPeriodsView' })
  periods(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    storeUuid?: string,
  ): Promise<PeriodRow[]> {
    return this.views.periods(scope, storeUuid);
  }

  /** Las cuentas bancarias, con lo que falta conciliar en cada una. */
  @Query(() => [FinancialAccountRow], { name: 'financialAccountsView' })
  financialAccounts(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    storeUuid?: string,
  ): Promise<FinancialAccountRow[]> {
    return this.views.financialAccounts(scope, storeUuid);
  }

  /** Los movimientos del estado de cuenta, con sus filtros. */
  @Query(() => BankTransactionsView, { name: 'bankTransactionsView' })
  bankTransactions(
    @Tenant() scope: TenantScope,
    @Args() args: FetchBankTransactionsArgs,
  ): Promise<BankTransactionsView> {
    return this.views.bankTransactions(scope, args);
  }

  /** Las conciliaciones, abiertas y terminadas. */
  @Query(() => [ReconciliationRow], { name: 'bankReconciliationsView' })
  reconciliations(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    storeUuid?: string,
  ): Promise<ReconciliationRow[]> {
    return this.views.reconciliations(scope, storeUuid);
  }

  // ─── Armado y cierre ────────────────────────────────────────────────────────

  /** Siembra el plan de cuentas, los diarios y los enlaces. Idempotente. */
  @Mutation(() => SuccessResponse)
  activateAccounting(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) storeUuid: string,
  ): Promise<SuccessResponse> {
    return this.setup.activate(scope, storeUuid);
  }

  /** Cierra el período y lleva su resultado al patrimonio. */
  @Mutation(() => SuccessResponse)
  closeAccountingPeriod(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.setup.closePeriod(scope, uuid, user.id);
  }

  /** Reabre un período cerrado y anula su asiento de cierre. */
  @Mutation(() => SuccessResponse)
  reopenAccountingPeriod(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.setup.reopenPeriod(scope, uuid);
  }

  /** Bloquea un período: el que ya se declaró y no se vuelve a tocar. */
  @Mutation(() => SuccessResponse)
  lockAccountingPeriod(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.setup.lockPeriod(scope, uuid);
  }

  // ─── Contabilizar la operación ──────────────────────────────────────────────

  /**
   * Contabiliza todo lo que falte en el rango.
   *
   * Devuelve el detalle por origen y no un simple "listo": cuando un origen
   * falla —a un artículo le falta el costo, un período está cerrado— hay que
   * poder ver cuál, y el resto sigue contabilizado.
   */
  @Mutation(() => [PostingOutcome])
  postAccountingEntries(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) storeUuid: string,
    @Args('from', { type: () => String }) from: string,
    @Args('to', { type: () => String }) to: string,
  ): Promise<PostingOutcome[]> {
    return this.posting.post(scope, storeUuid, from, to, user.id);
  }

  // ─── Asientos manuales ──────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  createJournalEntry(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('input') input: JournalEntryInput,
  ): Promise<SuccessResponse> {
    return this.write.createEntry(scope, input, user.id);
  }

  @Mutation(() => SuccessResponse)
  updateJournalEntry(
    @Tenant() scope: TenantScope,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('input') input: JournalEntryInput,
  ): Promise<SuccessResponse> {
    return this.write.updateEntry(scope, uuid, input);
  }

  @Mutation(() => SuccessResponse)
  postJournalEntry(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.write.postEntry(scope, uuid, user.id);
  }

  @Mutation(() => SuccessResponse)
  voidJournalEntry(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('reason', { type: () => String }) reason: string,
  ): Promise<SuccessResponse> {
    return this.write.voidEntry(scope, uuid, reason);
  }

  @Mutation(() => SuccessResponse)
  reverseJournalEntry(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('reason', { type: () => String }) reason: string,
  ): Promise<SuccessResponse> {
    return this.write.reverseEntry(scope, uuid, reason, user.id);
  }

  // ─── El plan de cuentas ─────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  saveAccount(
    @Tenant() scope: TenantScope,
    @Args('input') input: SaveAccountInput,
  ): Promise<SuccessResponse> {
    return this.write.saveAccount(scope, input);
  }

  /** Cambia a qué cuenta contabiliza el motor un tipo de operación. */
  @Mutation(() => SuccessResponse)
  setAccountingMapping(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) storeUuid: string,
    @Args('mappingCode', { type: () => String }) mappingCode: string,
    @Args('accountUuid', { type: () => String }) accountUuid: string,
  ): Promise<SuccessResponse> {
    return this.write.setMapping(scope, storeUuid, mappingCode, accountUuid);
  }

  // ─── Banco ──────────────────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  saveFinancialAccount(
    @Tenant() scope: TenantScope,
    @Args('input') input: FinancialAccountInput,
  ): Promise<SuccessResponse> {
    return this.write.saveFinancialAccount(scope, input);
  }

  @Mutation(() => SuccessResponse)
  registerBankTransaction(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('input') input: BankTransactionInput,
  ): Promise<SuccessResponse> {
    return this.write.registerBankTransaction(scope, input, user.id);
  }

  @Mutation(() => SuccessResponse)
  deleteBankTransaction(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.write.deleteBankTransaction(scope, uuid);
  }

  @Mutation(() => SuccessResponse)
  startBankReconciliation(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('input') input: StartReconciliationInput,
  ): Promise<SuccessResponse> {
    return this.write.startReconciliation(scope, input, user.id);
  }

  @Mutation(() => SuccessResponse)
  setBankTransactionReconciled(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('reconciled', { type: () => Boolean }) reconciled: boolean,
  ): Promise<SuccessResponse> {
    return this.write.toggleReconciled(scope, uuid, reconciled);
  }

  @Mutation(() => SuccessResponse)
  completeBankReconciliation(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.write.completeReconciliation(scope, uuid, user.id);
  }

  @Mutation(() => SuccessResponse)
  cancelBankReconciliation(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.write.cancelReconciliation(scope, uuid);
  }
}
