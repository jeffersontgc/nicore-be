import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { AuditAction, AuditActorType } from '../../utils/enums';

/**
 * Argumentos del registro de auditoría de una tienda.
 *
 * Los filtros no son una lista de campos: son **las preguntas que alguien se
 * hace cuando algo no cuadra**. "¿Quién cambió este precio?" pide filtrar por
 * entidad y por persona; "¿qué pasó el sábado?" pide un rango de fechas; "¿qué
 * hizo este vendedor?" pide filtrar por usuario. Sin esas cuatro, un listado de
 * auditoría se convierte en un muro de líneas que nadie recorre.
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

  /**
   * Quién lo hizo.
   *
   * Es la pregunta más frecuente de una auditoría y era la que no se podía
   * responder: sin este filtro había que leer línea por línea.
   */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  userUuid?: string;

  /**
   * En qué sucursal.
   *
   * Con varias sucursales abiertas, "quién tocó esto" casi siempre viene
   * acompañado de "y dónde".
   */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  /** Desde, inclusive. Fecha ISO. */
  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  dateFrom?: string;

  /**
   * Hasta, inclusive.
   *
   * El servicio la lleva al final del día: quien escribe una fecha espera que
   * ese día entre entero, no que corte a medianoche y se pierda la jornada.
   */
  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  dateTo?: string;
}
