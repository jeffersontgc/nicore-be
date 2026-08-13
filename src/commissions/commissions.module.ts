import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommissionEntry } from './entities/commission-entry.entity';
import { CommissionPlan } from './entities/commission-plan.entity';
import { CommissionRule } from './entities/commission-rule.entity';
import { EmployeeCommissionPlan } from './entities/employee-commission-plan.entity';
import { CommissionsResolver } from './resolvers/commissions.resolver';
import { CommissionsService } from './services/commissions.service';

/**
 * Módulo de comisiones: planes de comisión, sus reglas de cálculo,
 * la asignación de planes a empleados y los asientos de comisión generados.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      CommissionPlan,
      CommissionRule,
      EmployeeCommissionPlan,
      CommissionEntry,
    ]),
  ],
  providers: [CommissionsService, CommissionsResolver],
  exports: [TypeOrmModule, CommissionsService],
})
export class CommissionsModule {}
