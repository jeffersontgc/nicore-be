import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { FetchAuditLogsArgs } from '../dto/fetch-audit-logs.args';
import { AuditLog } from '../entities/audit-log.entity';
import { AuditLogsPaginated } from '../models/audit';
import { AuditService } from '../services/audit.service';

/**
 * Resolver GraphQL de auditoría. Solo consultas de lectura.
 */
@Resolver(() => AuditLog)
export class AuditResolver {
  constructor(private readonly auditService: AuditService) {}

  /** Listado paginado de registros de auditoría. */
  @Query(() => AuditLogsPaginated, { name: 'auditLogs' })
  @UseGuards(GqlAuthGuard)
  auditLogs(@Args() args: FetchAuditLogsArgs) {
    return this.auditService.findAll(args);
  }

  /** Detalle de un registro de auditoría por uuid (incluye cambios). */
  @Query(() => AuditLog, { name: 'auditLog' })
  @UseGuards(GqlAuthGuard)
  auditLog(@Args('uuid', { type: () => String }) uuid: string) {
    return this.auditService.findOne(uuid);
  }
}
