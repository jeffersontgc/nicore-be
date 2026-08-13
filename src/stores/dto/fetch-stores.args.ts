import { ArgsType, Field, Int } from '@nestjs/graphql';
import { IsEnum, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { StoreStatus } from '../../utils/enums';

/**
 * Argumentos de la query paginada de tiendas.
 */
@ArgsType()
export class FetchStoresArgs {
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

  /** Texto de búsqueda por nombre o razón social. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  /** Filtro por estado de la tienda. */
  @IsOptional()
  @IsEnum(StoreStatus)
  @Field(() => StoreStatus, { nullable: true })
  status?: StoreStatus;
}
