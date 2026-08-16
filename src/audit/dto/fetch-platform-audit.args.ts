import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AuditAction, AuditActorType } from '../../utils/enums';

/**
 * Argumentos del registro de auditoría de plataforma.
 *
 * A diferencia de `auditLogs`, no se acota a una tienda: en un módulo donde se
 * le corta el servicio a un cliente, la pregunta es *"¿quién hizo esto?"* sin
 * saber de antemano a qué tienda mirar.
 */
@ArgsType()
export class FetchPlatformAuditArgs {
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number = 1;

  @IsInt()
  @Min(1)
  @Max(100)
  @Field(() => Int, { defaultValue: 20 })
  take: number = 20;

  /** Busca en la descripción y en el tipo de entidad. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Field(() => String, { nullable: true })
  search?: string;

  @IsOptional()
  @IsEnum(AuditAction)
  @Field(() => AuditAction, { nullable: true })
  action?: AuditAction;

  /**
   * Quién la hizo: una persona, el propio sistema, la API o una tarea.
   *
   * Separa "lo hizo alguien" de "lo hizo un proceso", que es la primera
   * pregunta cuando algo cambió y nadie recuerda haberlo tocado.
   */
  @IsOptional()
  @IsEnum(AuditActorType)
  @Field(() => AuditActorType, { nullable: true })
  actorType?: AuditActorType;

  /** Tabla afectada: `stores`, `store_subscriptions`, `platform_charges`… */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Field(() => String, { nullable: true })
  entityType?: string;

  /** Quién lo hizo. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  userUuid?: string;

  /** Sobre qué tienda, cuando se sabe. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  dateFrom?: string;

  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  dateTo?: string;
}
