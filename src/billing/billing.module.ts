import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PlatformCharge } from './entities/platform-charge.entity';
import { PlatformPayment } from './entities/platform-payment.entity';
import { StoreSubscription } from '../subscriptions/entities/store-subscription.entity';
import { Store } from '../stores/entities/store.entity';
import { User } from '../users/entities/user.entity';
import { BillingService } from './services/billing.service';
import { BillingResolver } from './resolvers/billing.resolver';
import { AuditModule } from '../audit/audit.module';

/**
 * Cobranza presencial de la plataforma. Las entidades foráneas se registran
 * directamente en `forFeature` en vez de importar sus módulos, para evitar
 * dependencias circulares.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      PlatformCharge,
      PlatformPayment,
      StoreSubscription,
      Store,
      User,
    ]),
    AuditModule,
  ],
  providers: [BillingService, BillingResolver],
  exports: [TypeOrmModule, BillingService],
})
export class BillingModule {}
