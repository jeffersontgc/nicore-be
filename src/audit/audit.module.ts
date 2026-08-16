import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogChange } from './entities/audit-log-change.entity';
import { AuditLog } from './entities/audit-log.entity';
import { IdempotencyKey } from './entities/idempotency-key.entity';
import { AuditResolver } from './resolvers/audit.resolver';
import { AuditService } from './services/audit.service';
import { PlatformAuditService } from './services/platform-audit.service';
import { AuditWriterService } from './services/audit-writer.service';
import { PlatformAuditResolver } from './resolvers/platform-audit.resolver';

/**
 * Módulo de auditoría: registros de auditoría con su detalle de cambios
 * y claves de idempotencia.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([AuditLog, AuditLogChange, IdempotencyKey]),
  ],
  providers: [
    AuditService,
    AuditResolver,
    PlatformAuditService,
    PlatformAuditResolver,
    AuditWriterService,
  ],
  exports: [
    TypeOrmModule,
    AuditService,
    PlatformAuditService,
    AuditWriterService,
  ],
})
export class AuditModule {}
