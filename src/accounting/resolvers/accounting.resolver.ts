import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchJournalEntriesArgs } from '../dto/fetch-journal-entries.args';
import { Account } from '../entities/account.entity';
import { FinancialAccount } from '../entities/financial-account.entity';
import { JournalEntry } from '../entities/journal-entry.entity';
import { JournalEntriesPaginated } from '../models/accounting';
import { AccountingService } from '../services/accounting.service';

/**
 * Resolver de contabilidad.
 * Solo queries de lectura; el identificador público siempre es uuid.
 *
 * Todas las consultas van acotadas por TenantScope: el `storeUuid` que envía
 * el cliente sirve para filtrar, pero es TenantGuard quien verifica que esa
 * tienda le pertenezca antes de que la consulta llegue al servicio.
 */
@Resolver(() => JournalEntry)
@UseGuards(GqlAuthGuard, TenantGuard)
export class AccountingResolver {
  constructor(private readonly accountingService: AccountingService) {}

  /** Listado paginado de asientos contables. */
  @Query(() => JournalEntriesPaginated, { name: 'journalEntries' })
  journalEntries(
    @Tenant() scope: TenantScope,
    @Args() args: FetchJournalEntriesArgs,
  ): Promise<JournalEntriesPaginated> {
    return this.accountingService.findAll(scope, args);
  }

  /** Obtiene un asiento contable por uuid. */
  @Query(() => JournalEntry, { name: 'journalEntry' })
  journalEntry(
    @Tenant() scope: TenantScope,
    @Args('uuid') uuid: string,
  ): Promise<JournalEntry> {
    return this.accountingService.findOne(scope, uuid);
  }

  /**
   * Listado de cuentas del catálogo contable.
   *
   * `storeUuid` sigue declarado porque es el argumento que TenantGuard lee para
   * acotar el alcance a una tienda concreta; el cuerpo ya no lo usa.
   */
  @Query(() => [Account], { name: 'accounts' })
  accounts(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { nullable: true }) _storeUuid?: string,
  ): Promise<Account[]> {
    return this.accountingService.findAllAccounts(scope);
  }

  /** Listado de cuentas financieras (opcionalmente acotado a una tienda). */
  @Query(() => [FinancialAccount], { name: 'financialAccounts' })
  financialAccounts(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { nullable: true }) _storeUuid?: string,
  ): Promise<FinancialAccount[]> {
    return this.accountingService.findAllFinancialAccounts(scope);
  }
}
