import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchAppointmentsArgs } from '../dto/fetch-appointments.args';
import { Appointment } from '../entities/appointment.entity';
import { Service } from '../entities/service.entity';
import { ServiceCategory } from '../entities/service-category.entity';

/**
 * Servicio de agenda de citas.
 * Solo expone consultas de lectura (sin mutaciones por ahora).
 */
@Injectable()
export class AppointmentsService {
  constructor(
    @InjectRepository(Appointment)
    private readonly appointmentRepo: Repository<Appointment>,
    @InjectRepository(Service)
    private readonly serviceRepo: Repository<Service>,
    @InjectRepository(ServiceCategory)
    private readonly serviceCategoryRepo: Repository<ServiceCategory>,
  ) {}

  /** Listado paginado de citas con búsqueda y filtros opcionales. */
  async findAll(scope: TenantScope, args: FetchAppointmentsArgs) {
    const { page, take, search, status, customerUuid } = args;
    const skip = (page - 1) * take;

    // El alcance va primero y no es negociable: cualquier filtro posterior
    // acota dentro de las tiendas del usuario, nunca fuera. El `storeUuid` de
    // los argumentos ya lo resolvió TenantGuard dentro del alcance.
    const baseWhere: FindOptionsWhere<Appointment> = {
      storeId: In(scope.effectiveStoreIds),
    };
    if (status) baseWhere.status = status;
    if (customerUuid) baseWhere.customer = { uuid: customerUuid };

    const where = search
      ? [{ ...baseWhere, appointmentNumber: ILike(`%${search}%`) }]
      : baseWhere;

    const [data, total] = await this.appointmentRepo.findAndCount({
      where,
      relations: { store: true, storeBranch: true, customer: true },
      skip,
      take,
      order: { scheduledStart: 'DESC' },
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
   * Obtiene una cita por su uuid con sus relaciones directas.
   *
   * El alcance entra en el `where`, no en una comprobación posterior: así una
   * cita de otra tienda devuelve "no encontrada" en lugar de revelar que
   * existe pero no es accesible.
   */
  async findOne(scope: TenantScope, uuid: string): Promise<Appointment> {
    const appointment = await this.appointmentRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: {
        store: true,
        storeBranch: true,
        customer: true,
        employee: true,
        sale: true,
        services: { service: true },
      },
    });
    if (!appointment) {
      throw new NotFoundException(`Cita ${uuid} no encontrada`);
    }
    return appointment;
  }

  /** Listado simple de servicios agendables del alcance. */
  async findAllServices(scope: TenantScope): Promise<Service[]> {
    return this.serviceRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      relations: { serviceCategory: true },
      order: { name: 'ASC' },
    });
  }

  /** Listado simple de categorías de servicio del alcance. */
  async findAllServiceCategories(
    scope: TenantScope,
  ): Promise<ServiceCategory[]> {
    return this.serviceCategoryRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      order: { name: 'ASC' },
    });
  }
}
