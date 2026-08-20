import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AccountingModule } from '../accounting/accounting.module';
import { CommissionEntry } from './entities/commission-entry.entity';
import { CommissionPlan } from './entities/commission-plan.entity';
import { CommissionRule } from './entities/commission-rule.entity';
import { EmployeeCommissionPlan } from './entities/employee-commission-plan.entity';
import { CommissionsResolver } from './resolvers/commissions.resolver';
import { CommissionViewsResolver } from './resolvers/commission-views.resolver';
import { CommissionEngineService } from './services/commission-engine.service';
import { CommissionPlansService } from './services/commission-plans.service';
import { CommissionSettlementsService } from './services/commission-settlements.service';
import { CommissionViewsService } from './services/commission-views.service';
import { CommissionsService } from './services/commissions.service';

/**
 * Comisiones: los planes, sus reglas, a quién se le aplican, el devengo y la
 * liquidación.
 *
 * **Importa `AccountingModule`** porque devengar y pagar una comisión son hechos
 * contables: al aprobarse nace el gasto y la deuda con la persona, y al pagarse
 * sale la plata. Se escriben con el mismo `PostingService` que usa el motor
 * contable, no con una copia: así el cuadre, el período abierto y los enlaces se
 * comprueban en un solo sitio. Si la tienda no lleva libros, el asiento se salta
 * sin ruido —las comisiones no dependen de la contabilidad—.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      CommissionPlan,
      CommissionRule,
      EmployeeCommissionPlan,
      CommissionEntry,
    ]),
    AccountingModule,
  ],
  providers: [
    CommissionsService,
    CommissionEngineService,
    CommissionPlansService,
    CommissionSettlementsService,
    CommissionViewsService,
    CommissionsResolver,
    CommissionViewsResolver,
  ],
  exports: [TypeOrmModule, CommissionsService, CommissionEngineService],
})
export class CommissionsModule {}
