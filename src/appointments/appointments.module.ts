import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Appointment } from './entities/appointment.entity';
import { AppointmentService } from './entities/appointment-service.entity';
import { AppointmentStatusHistory } from './entities/appointment-status-history.entity';
import { EmployeeService } from './entities/employee-service.entity';
import { Service } from './entities/service.entity';
import { ServiceCategory } from './entities/service-category.entity';
import { AppointmentsResolver } from './resolvers/appointments.resolver';
import { AppointmentsService } from './services/appointments.service';

/**
 * Módulo de agenda de citas: categorías de servicio, servicios agendables,
 * asignación de servicios a empleados, citas, sus líneas de servicio e
 * historial de estados.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      ServiceCategory,
      Service,
      EmployeeService,
      Appointment,
      AppointmentService,
      AppointmentStatusHistory,
    ]),
  ],
  providers: [AppointmentsService, AppointmentsResolver],
  exports: [TypeOrmModule, AppointmentsService],
})
export class AppointmentsModule {}
