import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Store } from '../stores/entities/store.entity';
import { BusinessTypeModule } from './entities/business-type-module.entity';
// La entidad del catálogo se llama `Module` igual que el decorador de Nest, así
// que se importa con alias: sin él, uno de los dos quedaría tapado.
import { Module as ModuleEntity } from './entities/module.entity';
import { PlanLimit } from './entities/plan-limit.entity';
import { PlanModule } from './entities/plan-module.entity';
import { Plan } from './entities/plan.entity';
import { StoreLimit } from './entities/store-limit.entity';
import { StoreModule } from './entities/store-module.entity';
import { StoreSubscription } from './entities/store-subscription.entity';
import { SubscriptionsResolver } from './resolvers/subscriptions.resolver';
import { SubscriptionsService } from './services/subscriptions.service';
import { PlatformCatalogsService } from './services/platform-catalogs.service';
import { PlatformCatalogsResolver } from './resolvers/platform-catalogs.resolver';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ModuleEntity,
      Plan,
      PlanModule,
      PlanLimit,
      BusinessTypeModule,
      StoreSubscription,
      StoreModule,
      StoreLimit,
      Store,
    ]),
    AuditModule,
  ],
  providers: [
    SubscriptionsService,
    SubscriptionsResolver,
    PlatformCatalogsService,
    PlatformCatalogsResolver,
  ],
  exports: [TypeOrmModule, SubscriptionsService, PlatformCatalogsService],
})
export class SubscriptionsModule {}
