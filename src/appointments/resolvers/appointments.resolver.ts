import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchAppointmentsArgs } from '../dto/fetch-appointments.args';
import { Appointment } from '../entities/appointment.entity';
import { Service } from '../entities/service.entity';
import { ServiceCategory } from '../entities/service-category.entity';
import { AppointmentsPaginated } from '../models/appointments';
import { AppointmentsService } from '../services/appointments.service';

/**
 * Resolver de la agenda de citas.
 * Solo queries de lectura; el identificador público siempre es uuid.
 *
 * Todas las consultas van acotadas por TenantScope: el `storeUuid` que envía
 * el cliente sirve para filtrar, pero es TenantGuard quien verifica que esa
 * tienda le pertenezca antes de que la consulta llegue al servicio.
 */
@Resolver(() => Appointment)
@UseGuards(GqlAuthGuard, TenantGuard)
export class AppointmentsResolver {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  /** Listado paginado de citas. */
  @Query(() => AppointmentsPaginated, { name: 'appointments' })
  appointments(
    @Tenant() scope: TenantScope,
    @Args() args: FetchAppointmentsArgs,
  ): Promise<AppointmentsPaginated> {
    return this.appointmentsService.findAll(scope, args);
  }

  /** Obtiene una cita por uuid. */
  @Query(() => Appointment, { name: 'appointment' })
  appointment(
    @Tenant() scope: TenantScope,
    @Args('uuid') uuid: string,
  ): Promise<Appointment> {
    return this.appointmentsService.findOne(scope, uuid);
  }

  /**
   * Listado de servicios agendables.
   *
   * El argumento `storeUuid` se mantiene porque es el que lee TenantGuard para
   * acotar el alcance; el servicio ya no lo necesita suelto.
   */
  @Query(() => [Service], { name: 'services' })
  services(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { nullable: true }) _storeUuid?: string,
  ): Promise<Service[]> {
    return this.appointmentsService.findAllServices(scope);
  }

  /** Listado de categorías de servicio. */
  @Query(() => [ServiceCategory], { name: 'serviceCategories' })
  serviceCategories(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { nullable: true }) _storeUuid?: string,
  ): Promise<ServiceCategory[]> {
    return this.appointmentsService.findAllServiceCategories(scope);
  }
}
