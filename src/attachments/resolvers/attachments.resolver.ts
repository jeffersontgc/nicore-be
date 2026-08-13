import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchAttachmentsArgs } from '../dto/fetch-attachments.args';
import { Attachment } from '../entities/attachment.entity';
import { AttachmentsPaginated } from '../models/attachments';
import { AttachmentsService } from '../services/attachments.service';

/**
 * Resolver GraphQL de adjuntos. Solo consultas de lectura.
 *
 * Todas las consultas van acotadas por TenantScope: el `storeUuid` que envía
 * el cliente sirve para filtrar, pero es TenantGuard quien verifica que esa
 * tienda le pertenezca antes de que la consulta llegue al servicio.
 */
@Resolver(() => Attachment)
@UseGuards(GqlAuthGuard, TenantGuard)
export class AttachmentsResolver {
  constructor(private readonly attachmentsService: AttachmentsService) {}

  /** Listado paginado de adjuntos. */
  @Query(() => AttachmentsPaginated, { name: 'attachments' })
  attachments(
    @Tenant() scope: TenantScope,
    @Args() args: FetchAttachmentsArgs,
  ) {
    return this.attachmentsService.findAll(scope, args);
  }

  /** Detalle de un adjunto por uuid. */
  @Query(() => Attachment, { name: 'attachment' })
  attachment(
    @Tenant() scope: TenantScope,
    @Args('uuid', { type: () => String }) uuid: string,
  ) {
    return this.attachmentsService.findOne(scope, uuid);
  }
}
