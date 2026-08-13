import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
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
  async findAll(scope: TenantScope, args: FetchCommissionEntriesArgs) {
    const { page, take, status, employeeUuid } = args;
    const skip = (page - 1) * take;

    // El alcance va primero y no es negociable: cualquier filtro posterior
    // acota dentro de las tiendas del usuario, nunca fuera.
    const where: FindOptionsWhere<CommissionEntry> = {
      storeId: In(scope.effectiveStoreIds),
    };
    if (status) where.status = status;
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

  /**
   * Obtiene un plan de comisiones por su uuid con sus reglas.
   *
   * El alcance entra en el `where`, no en una comprobación posterior: así un
   * plan de otra tienda devuelve "no encontrado" en lugar de revelar que
   * existe pero no es accesible.
   */
  async findOne(scope: TenantScope, uuid: string): Promise<CommissionPlan> {
    const commissionPlan = await this.commissionPlanRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: { store: true, rules: true },
    });
    if (!commissionPlan) {
      throw new NotFoundException(`Plan de comisiones ${uuid} no encontrado`);
    }
    return commissionPlan;
  }

  /** Listado simple de planes de comisiones del alcance. */
  async findAllPlans(scope: TenantScope): Promise<CommissionPlan[]> {
    return this.commissionPlanRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      order: { name: 'ASC' },
    });
  }
}
