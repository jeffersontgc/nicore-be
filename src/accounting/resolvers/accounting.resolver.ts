import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { FetchJournalEntriesArgs } from '../dto/fetch-journal-entries.args';
import { Account } from '../entities/account.entity';
import { FinancialAccount } from '../entities/financial-account.entity';
import { JournalEntry } from '../entities/journal-entry.entity';
import { JournalEntriesPaginated } from '../models/accounting';
import { AccountingService } from '../services/accounting.service';

/**
 * Resolver de contabilidad.
 * Solo queries de lectura; el identificador público siempre es uuid.
 */
@Resolver(() => JournalEntry)
export class AccountingResolver {
  constructor(private readonly accountingService: AccountingService) {}

  /** Listado paginado de asientos contables. */
  @UseGuards(GqlAuthGuard)
  @Query(() => JournalEntriesPaginated, { name: 'journalEntries' })
  journalEntries(
    @Args() args: FetchJournalEntriesArgs,
  ): Promise<JournalEntriesPaginated> {
    return this.accountingService.findAll(args);
  }

  /** Obtiene un asiento contable por uuid. */
  @UseGuards(GqlAuthGuard)
  @Query(() => JournalEntry, { name: 'journalEntry' })
  journalEntry(@Args('uuid') uuid: string): Promise<JournalEntry> {
    return this.accountingService.findOne(uuid);
  }

  /** Listado de cuentas del catálogo contable (opcionalmente por tienda). */
  @UseGuards(GqlAuthGuard)
  @Query(() => [Account], { name: 'accounts' })
  accounts(
    @Args('storeUuid', { nullable: true }) storeUuid?: string,
  ): Promise<Account[]> {
    return this.accountingService.findAllAccounts(storeUuid);
  }

  /** Listado de cuentas financieras (opcionalmente por tienda). */
  @UseGuards(GqlAuthGuard)
  @Query(() => [FinancialAccount], { name: 'financialAccounts' })
  financialAccounts(
    @Args('storeUuid', { nullable: true }) storeUuid?: string,
  ): Promise<FinancialAccount[]> {
    return this.accountingService.findAllFinancialAccounts(storeUuid);
  }
}
