import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Repository } from 'typeorm';
import { FetchCommissionEntriesArgs } from '../dto/fetch-commission-entries.args';
import { CommissionEntry } from '../entities/commission-entry.entity';
import { CommissionPlan } from '../entities/commission-plan.entity';

/**
 * Servicio de comisiones.
 * Solo expone consultas de lectura (sin mutaciones ni lógica de cálculo).
 */
@Injectable()
export class CommissionsService {
  constructor(
    @InjectRepository(CommissionEntry)
    private readonly commissionEntryRepo: Repository<CommissionEntry>,
    @InjectRepository(CommissionPlan)
    private readonly commissionPlanRepo: Repository<CommissionPlan>,
  ) {}

  /** Listado paginado de asientos de comisión con filtros opcionales. */
  async findAll(args: FetchCommissionEntriesArgs) {
    const { page, take, status, storeUuid, employeeUuid } = args;
    const skip = (page - 1) * take;

    const where: FindOptionsWhere<CommissionEntry> = {};
    if (status) where.status = status;
    if (storeUuid) where.store = { uuid: storeUuid };
    if (employeeUuid) where.employee = { uuid: employeeUuid };

    const [data, total] = await this.commissionEntryRepo.findAndCount({
      where,
      relations: { store: true, employee: true, commissionRule: true },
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

  /** Obtiene un plan de comisiones por su uuid con sus reglas. */
  async findOne(uuid: string): Promise<CommissionPlan> {
    const commissionPlan = await this.commissionPlanRepo.findOne({
      where: { uuid },
      relations: { store: true, rules: true },
    });
    if (!commissionPlan) {
      throw new NotFoundException(`Plan de comisiones ${uuid} no encontrado`);
    }
    return commissionPlan;
  }

  /** Listado simple de planes de comisiones (filtrable por tienda). */
  async findAllPlans(storeUuid?: string): Promise<CommissionPlan[]> {
    return this.commissionPlanRepo.find({
      where: storeUuid ? { store: { uuid: storeUuid } } : {},
      order: { name: 'ASC' },
    });
  }
}
