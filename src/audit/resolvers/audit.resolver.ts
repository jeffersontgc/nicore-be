import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchAuditLogsArgs } from '../dto/fetch-audit-logs.args';
import { AuditLogDetail } from '../models/audit-detail';
import { AuditLog } from '../entities/audit-log.entity';
import { AuditActor } from '../models/audit-actor';
import { AuditLogsPaginated } from '../models/audit';
import { AuditAction } from '../../utils/enums';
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

  /**
   * El detalle de un registro, con su vecindad.
   *
   * Aparte de `auditLog`, que devuelve la entidad: esto es lo que necesita una
   * pantalla —quién, desde dónde, qué cambió campo a campo, qué más se escribió
   * en la misma petición y qué le ha pasado antes al mismo objeto—. Ver
   * docs/audit-trail.md.
   */
  @Query(() => AuditLogDetail, { name: 'auditLogDetail' })
  auditLogDetail(
    @Tenant() scope: TenantScope,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<AuditLogDetail> {
    return this.auditService.findDetail(scope, uuid);
  }

  // ─── Catálogos para los filtros ─────────────────────────────────────────────
  //
  // Salen de lo que esta tienda tiene registrado, no del enum ni de la tabla de
  // usuarios: un desplegable lleno de opciones que nunca devuelven nada es peor
  // que no tener filtro.

  @Query(() => [AuditAction], { name: 'myAuditActions' })
  myAuditActions(@Tenant() scope: TenantScope): Promise<AuditAction[]> {
    return this.auditService.findActions(scope);
  }

  @Query(() => [String], { name: 'myAuditEntityTypes' })
  myAuditEntityTypes(@Tenant() scope: TenantScope): Promise<string[]> {
    return this.auditService.findEntityTypes(scope);
  }

  @Query(() => [AuditActor], { name: 'myAuditActors' })
  myAuditActors(@Tenant() scope: TenantScope): Promise<AuditActor[]> {
    return this.auditService.findActors(scope);
  }
}
