import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';

import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { PlatformAdminGuard } from '../../auth/guards/platform-admin.guard';
import { AuditAction } from '../../utils/enums';
import { FetchPlatformAuditArgs } from '../dto/fetch-platform-audit.args';
import {
  PlatformAuditDetail,
  PlatformAuditPaginated,
  PlatformAuditRow,
} from '../models/platform-audit';
import { PlatformAuditService } from '../services/platform-audit.service';

/**
 * Registro de auditoría de plataforma.
 *
 * Solo lectura, y es deliberado: un registro que se puede editar o borrar no
 * sirve para responder *"¿quién hizo esto?"*. Las entradas las escriben las
 * operaciones al ocurrir, nunca a mano.
 */
@Resolver(() => PlatformAuditRow)
@UseGuards(GqlAuthGuard, PlatformAdminGuard)
export class PlatformAuditResolver {
  constructor(private readonly auditService: PlatformAuditService) {}

  /** El registro completo, con filtros. */
  @Query(() => PlatformAuditPaginated, { name: 'platformAuditLogs' })
  platformAuditLogs(@Args() args: FetchPlatformAuditArgs) {
    return this.auditService.findAll(args);
  }

  /** Una entrada con su diff campo a campo. */
  @Query(() => PlatformAuditDetail, { name: 'platformAuditLog' })
  platformAuditLog(@Args('uuid', { type: () => String }) uuid: string) {
    return this.auditService.findOne(uuid);
  }

  /** Los tipos de entidad presentes, para poblar el filtro. */
  @Query(() => [String], { name: 'auditEntityTypes' })
  auditEntityTypes() {
    return this.auditService.findEntityTypes();
  }

  /**
   * Las acciones presentes, para poblar el filtro.
   *
   * Salen de los datos y no del enum: este tiene veinticuatro valores y
   * ofrecerlos todos llenaría el desplegable de opciones que no devuelven nada.
   */
  @Query(() => [AuditAction], { name: 'auditActions' })
  auditActions() {
    return this.auditService.findActions();
  }
}
