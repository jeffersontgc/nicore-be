import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchJournalEntriesArgs } from '../dto/fetch-journal-entries.args';
import { Account } from '../entities/account.entity';
import { FinancialAccount } from '../entities/financial-account.entity';
import { JournalEntry } from '../entities/journal-entry.entity';

/**
 * Servicio de contabilidad.
 * Solo expone consultas de lectura (sin mutaciones por ahora).
 */
@Injectable()
export class AccountingService {
  constructor(
    @InjectRepository(JournalEntry)
    private readonly journalEntryRepo: Repository<JournalEntry>,
    @InjectRepository(Account)
    private readonly accountRepo: Repository<Account>,
    @InjectRepository(FinancialAccount)
    private readonly financialAccountRepo: Repository<FinancialAccount>,
  ) {}

  /** Listado paginado de asientos contables con búsqueda y filtros opcionales. */
  async findAll(scope: TenantScope, args: FetchJournalEntriesArgs) {
    const { page, take, search, status } = args;
    const skip = (page - 1) * take;

    // El alcance va primero y no es negociable: cualquier filtro posterior
    // acota dentro de las tiendas del usuario, nunca fuera.
    const baseWhere: FindOptionsWhere<JournalEntry> = {
      storeId: In(scope.effectiveStoreIds),
    };
    if (status) baseWhere.status = status;

    const where = search
      ? [
          { ...baseWhere, entryNumber: ILike(`%${search}%`) },
          { ...baseWhere, description: ILike(`%${search}%`) },
        ]
      : baseWhere;

    const [data, total] = await this.journalEntryRepo.findAndCount({
      where,
      relations: { store: true, accountingPeriod: true, journal: true },
      skip,
      take,
      order: { createdAt: 'DESC' },
    });
    const lastPage = Math.ceil(total / take);
    return {
      data,
      total,
      currentPage: page,
      prevPage: page - 1 < 1 ? null : page - 1,
      nextPage: page + 1 > lastPage ? null : page + 1,
      lastPage,
    };
  }

  /**
   * Obtiene un asiento contable por su uuid con sus relaciones directas.
   *
   * El alcance entra en el `where`, no en una comprobación posterior: así un
   * asiento de otra tienda devuelve "no encontrado" en lugar de revelar que
   * existe pero no es accesible.
   */
  async findOne(scope: TenantScope, uuid: string): Promise<JournalEntry> {
    const journalEntry = await this.journalEntryRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: {
        store: true,
        accountingPeriod: true,
        journal: true,
        lines: { account: true },
      },
    });
    if (!journalEntry) {
      throw new NotFoundException(`Asiento contable ${uuid} no encontrado`);
    }
    return journalEntry;
  }

  /** Listado simple de cuentas del catálogo contable del alcance. */
  async findAllAccounts(scope: TenantScope): Promise<Account[]> {
    return this.accountRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      order: { code: 'ASC' },
    });
  }

  /** Listado simple de cuentas financieras del alcance. */
  async findAllFinancialAccounts(
    scope: TenantScope,
  ): Promise<FinancialAccount[]> {
    return this.financialAccountRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      order: { name: 'ASC' },
    });
  }
}
