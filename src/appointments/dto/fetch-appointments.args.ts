import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { AppointmentStatus } from '../../utils/enums';

/** Argumentos de consulta paginada de citas. */
@ArgsType()
export class FetchAppointmentsArgs {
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

  /** Texto de búsqueda por número de cita. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  /** Filtrar por estado de la cita. */
  @IsOptional()
  @IsEnum(AppointmentStatus)
  @Field(() => AppointmentStatus, { nullable: true })
  status?: AppointmentStatus;

  /** Filtrar por tienda (uuid). */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  /** Filtrar por cliente (uuid). */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  customerUuid?: string;
}
