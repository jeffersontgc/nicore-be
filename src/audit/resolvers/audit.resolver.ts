import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchAuditLogsArgs } from '../dto/fetch-audit-logs.args';
import { AuditLog } from '../entities/audit-log.entity';
import { AuditLogsPaginated } from '../models/audit';
import { AuditService } from '../services/audit.service';

/**
 * Resolver GraphQL de auditoría. Solo consultas de lectura.
 *
 * Todas las consultas van acotadas por TenantScope: el `storeUuid` que envía
 * el cliente sirve para filtrar, pero es TenantGuard quien verifica que esa
 * tienda le pertenezca antes de que la consulta llegue al servicio.
 */
@Resolver(() => AuditLog)
@UseGuards(GqlAuthGuard, TenantGuard)
export class AuditResolver {
  constructor(private readonly auditService: AuditService) {}

  /** Listado paginado de registros de auditoría. */
  @Query(() => AuditLogsPaginated, { name: 'auditLogs' })
  auditLogs(@Tenant() scope: TenantScope, @Args() args: FetchAuditLogsArgs) {
    return this.auditService.findAll(scope, args);
  }

  /** Detalle de un registro de auditoría por uuid (incluye cambios). */
  @Query(() => AuditLog, { name: 'auditLog' })
  auditLog(
    @Tenant() scope: TenantScope,
    @Args('uuid', { type: () => String }) uuid: string,
  ) {
    return this.auditService.findOne(scope, uuid);
  }
}
