import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { DeliveryStatus } from '../../utils/enums';

/** Argumentos de consulta paginada de entregas. */
@ArgsType()
export class FetchDeliveriesArgs {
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

  /** Texto de búsqueda por número de entrega. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  /** Filtrar por estado de la entrega. */
  @IsOptional()
  @IsEnum(DeliveryStatus)
  @Field(() => DeliveryStatus, { nullable: true })
  status?: DeliveryStatus;

  /** Filtrar por tienda (uuid). */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;
}
