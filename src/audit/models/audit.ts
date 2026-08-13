import { Field, Int, ObjectType } from '@nestjs/graphql';
import { AuditLog } from '../entities/audit-log.entity';

/**
 * Respuesta paginada estándar para el listado de registros de auditoría.
 */
@ObjectType()
export class AuditLogsPaginated {
  @Field(() => [AuditLog])
  data: AuditLog[];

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
