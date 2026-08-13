import { Field, Int, ObjectType } from '@nestjs/graphql';
import { Attachment } from '../entities/attachment.entity';

/**
 * Respuesta paginada estándar para el listado de adjuntos.
 */
@ObjectType()
export class AttachmentsPaginated {
  @Field(() => [Attachment])
  data: Attachment[];

  @Field(() => Int)
  total: number;

  @Field(() => Int, { nullable: true })
  currentPage: number | null;

  @Field(() => Int, { nullable: true })
  prevPage: number | null;

  @Field(() => Int, { nullable: true })
  nextPage: number | null;

  @Field(() => Int, { nullable: true })
  lastPage: number | null;
}
