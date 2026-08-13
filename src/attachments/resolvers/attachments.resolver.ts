import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { FetchAttachmentsArgs } from '../dto/fetch-attachments.args';
import { Attachment } from '../entities/attachment.entity';
import { AttachmentsPaginated } from '../models/attachments';
import { AttachmentsService } from '../services/attachments.service';

/**
 * Resolver GraphQL de adjuntos. Solo consultas de lectura.
 */
@Resolver(() => Attachment)
export class AttachmentsResolver {
  constructor(private readonly attachmentsService: AttachmentsService) {}

  /** Listado paginado de adjuntos. */
  @Query(() => AttachmentsPaginated, { name: 'attachments' })
  @UseGuards(GqlAuthGuard)
  attachments(@Args() args: FetchAttachmentsArgs) {
    return this.attachmentsService.findAll(args);
  }

  /** Detalle de un adjunto por uuid. */
  @Query(() => Attachment, { name: 'attachment' })
  @UseGuards(GqlAuthGuard)
  attachment(@Args('uuid', { type: () => String }) uuid: string) {
    return this.attachmentsService.findOne(uuid);
  }
}
