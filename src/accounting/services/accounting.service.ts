import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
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
  async findAll(args: FetchJournalEntriesArgs) {
    const { page, take, search, status, storeUuid } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<JournalEntry> = {};
    if (status) baseWhere.status = status;
    if (storeUuid) baseWhere.store = { uuid: storeUuid };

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

  /** Obtiene un asiento contable por su uuid con sus relaciones directas. */
  async findOne(uuid: string): Promise<JournalEntry> {
    const journalEntry = await this.journalEntryRepo.findOne({
      where: { uuid },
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

  /** Listado simple de cuentas del catálogo contable (filtrable por tienda). */
  async findAllAccounts(storeUuid?: string): Promise<Account[]> {
    return this.accountRepo.find({
      where: storeUuid ? { store: { uuid: storeUuid } } : {},
      order: { code: 'ASC' },
    });
  }

  /** Listado simple de cuentas financieras (filtrable por tienda). */
  async findAllFinancialAccounts(
    storeUuid?: string,
  ): Promise<FinancialAccount[]> {
    return this.financialAccountRepo.find({
      where: storeUuid ? { store: { uuid: storeUuid } } : {},
      order: { name: 'ASC' },
    });
  }
}
