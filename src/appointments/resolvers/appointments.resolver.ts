import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { FetchAppointmentsArgs } from '../dto/fetch-appointments.args';
import { Appointment } from '../entities/appointment.entity';
import { Service } from '../entities/service.entity';
import { ServiceCategory } from '../entities/service-category.entity';
import { AppointmentsPaginated } from '../models/appointments';
import { AppointmentsService } from '../services/appointments.service';

/**
 * Resolver de la agenda de citas.
 * Solo queries de lectura; el identificador público siempre es uuid.
 */
@Resolver(() => Appointment)
export class AppointmentsResolver {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  /** Listado paginado de citas. */
  @UseGuards(GqlAuthGuard)
  @Query(() => AppointmentsPaginated, { name: 'appointments' })
  appointments(
    @Args() args: FetchAppointmentsArgs,
  ): Promise<AppointmentsPaginated> {
    return this.appointmentsService.findAll(args);
  }

  /** Obtiene una cita por uuid. */
  @UseGuards(GqlAuthGuard)
  @Query(() => Appointment, { name: 'appointment' })
  appointment(@Args('uuid') uuid: string): Promise<Appointment> {
    return this.appointmentsService.findOne(uuid);
  }

  /** Listado de servicios agendables (opcionalmente por tienda). */
  @UseGuards(GqlAuthGuard)
  @Query(() => [Service], { name: 'services' })
  services(
    @Args('storeUuid', { nullable: true }) storeUuid?: string,
  ): Promise<Service[]> {
    return this.appointmentsService.findAllServices(storeUuid);
  }

  /** Listado de categorías de servicio (opcionalmente por tienda). */
  @UseGuards(GqlAuthGuard)
  @Query(() => [ServiceCategory], { name: 'serviceCategories' })
  serviceCategories(
    @Args('storeUuid', { nullable: true }) storeUuid?: string,
  ): Promise<ServiceCategory[]> {
    return this.appointmentsService.findAllServiceCategories(storeUuid);
  }
}
