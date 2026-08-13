import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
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
  async findAll(args: FetchAppointmentsArgs) {
    const { page, take, search, status, storeUuid, customerUuid } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<Appointment> = {};
    if (status) baseWhere.status = status;
    if (storeUuid) baseWhere.store = { uuid: storeUuid };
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

  /** Obtiene una cita por su uuid con sus relaciones directas. */
  async findOne(uuid: string): Promise<Appointment> {
    const appointment = await this.appointmentRepo.findOne({
      where: { uuid },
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

  /** Listado simple de servicios agendables (filtrable por tienda). */
  async findAllServices(storeUuid?: string): Promise<Service[]> {
    return this.serviceRepo.find({
      where: storeUuid ? { store: { uuid: storeUuid } } : {},
      relations: { serviceCategory: true },
      order: { name: 'ASC' },
    });
  }

  /** Listado simple de categorías de servicio (filtrable por tienda). */
  async findAllServiceCategories(
    storeUuid?: string,
  ): Promise<ServiceCategory[]> {
    return this.serviceCategoryRepo.find({
      where: storeUuid ? { store: { uuid: storeUuid } } : {},
      order: { name: 'ASC' },
    });
  }
}
