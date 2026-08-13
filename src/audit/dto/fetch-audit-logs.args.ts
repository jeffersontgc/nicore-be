import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { AuditAction, AuditActorType } from '../../utils/enums';

/**
 * Argumentos de consulta para el listado paginado de registros de auditoría.
 */
@ArgsType()
export class FetchAuditLogsArgs {
  /** Página a consultar (comienza en 1). */
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  /** Cantidad de registros por página. */
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 20 })
  take: number;

  /** Texto de búsqueda (tipo de entidad o descripción). */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  /** Filtrar por tienda (uuid). Lo verifica TenantGuard antes de la consulta. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  /** Filtro por acción auditada. */
  @IsOptional()
  @IsEnum(AuditAction)
  @Field(() => AuditAction, { nullable: true })
  action?: AuditAction;

  /** Filtro por tipo de actor. */
  @IsOptional()
  @IsEnum(AuditActorType)
  @Field(() => AuditActorType, { nullable: true })
  actorType?: AuditActorType;

  /** Filtro por tipo de entidad afectada (referencia polimórfica). */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  entityType?: string;

  /** Filtro por identificador de la entidad afectada. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  entityId?: string;
}
