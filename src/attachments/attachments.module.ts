import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Attachment } from './entities/attachment.entity';
import { AttachmentsResolver } from './resolvers/attachments.resolver';
import { AttachmentsService } from './services/attachments.service';

/**
 * Módulo de adjuntos: archivos vinculados polimórficamente
 * a las entidades del sistema.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Attachment])],
  providers: [AttachmentsService, AttachmentsResolver],
  exports: [TypeOrmModule, AttachmentsService],
})
export class AttachmentsModule {}
