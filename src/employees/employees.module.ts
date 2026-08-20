import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Store } from '../stores/entities/store.entity';
import { Department } from './entities/department.entity';
import { Employee } from './entities/employee.entity';
import { EmployeeAttendance } from './entities/employee-attendance.entity';
import { EmployeeBranch } from './entities/employee-branch.entity';
import { EmployeeCompensation } from './entities/employee-compensation.entity';
import { EmployeeContract } from './entities/employee-contract.entity';
import { EmployeeDocument } from './entities/employee-document.entity';
import { EmployeeLeave } from './entities/employee-leave.entity';
import { EmployeeLeaveType } from './entities/employee-leave-type.entity';
import { EmployeePosition } from './entities/employee-position.entity';
import { EmployeeSchedule } from './entities/employee-schedule.entity';
import { EmployeeStatusHistory } from './entities/employee-status-history.entity';
import { EmployeeUser } from './entities/employee-user.entity';
import { Position } from './entities/position.entity';
import { EmployeesResolver } from './resolvers/employees.resolver';
import { EmployeeViewsResolver } from './resolvers/employee-views.resolver';
import { EmployeesService } from './services/employees.service';
import { EmployeesWriteService } from './services/employees-write.service';
import { EmployeeViewsService } from './services/employee-views.service';

/** Módulo de gestión de empleados (RRHH). */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Employee,
      EmployeeUser,
      EmployeeBranch,
      Department,
      Position,
      EmployeePosition,
      EmployeeContract,
      EmployeeCompensation,
      EmployeeSchedule,
      EmployeeAttendance,
      EmployeeLeaveType,
      EmployeeLeave,
      EmployeeDocument,
      EmployeeStatusHistory,
      // Entidad foránea usada por las consultas del servicio (filtro por tienda)
      Store,
    ]),
  ],
  providers: [
    EmployeesService,
    EmployeesWriteService,
    EmployeeViewsService,
    EmployeesResolver,
    EmployeeViewsResolver,
  ],
  exports: [TypeOrmModule, EmployeesService],
})
export class EmployeesModule {}
