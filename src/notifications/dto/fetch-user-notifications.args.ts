import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { NotificationPriority } from '../../utils/enums';

/** Argumentos de consulta paginada de la bandeja de notificaciones del usuario. */
@ArgsType()
export class FetchUserNotificationsArgs {
  /** Página a consultar (1-indexada). */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  /** Cantidad de registros por página. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 20 })
  take: number;

  /** Texto de búsqueda por título de la notificación. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  /** Filtrar por estado de lectura. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isRead?: boolean;

  /** Filtrar por estado de archivado. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isArchived?: boolean;

  /** Filtrar por prioridad de la notificación. */
  @IsOptional()
  @IsEnum(NotificationPriority)
  @Field(() => NotificationPriority, { nullable: true })
  priority?: NotificationPriority;
}
