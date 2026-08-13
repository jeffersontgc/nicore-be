import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { AttachmentStatus, AttachmentVisibility } from '../../utils/enums';

/**
 * Argumentos de consulta para el listado paginado de adjuntos.
 */
@ArgsType()
export class FetchAttachmentsArgs {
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

  /** Texto de búsqueda (nombre original o título del archivo). */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  /** Filtrar por tienda (uuid). Lo verifica TenantGuard antes de la consulta. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  /** Filtro por estado del adjunto. */
  @IsOptional()
  @IsEnum(AttachmentStatus)
  @Field(() => AttachmentStatus, { nullable: true })
  status?: AttachmentStatus;

  /** Filtro por visibilidad del adjunto. */
  @IsOptional()
  @IsEnum(AttachmentVisibility)
  @Field(() => AttachmentVisibility, { nullable: true })
  visibility?: AttachmentVisibility;

  /** Filtro por tipo de entidad asociada (referencia polimórfica). */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  entityType?: string;

  /** Filtro por identificador de la entidad asociada. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  entityId?: string;
}
