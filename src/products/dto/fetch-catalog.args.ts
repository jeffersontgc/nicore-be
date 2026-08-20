import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

import { ProductStatus } from '../../utils/enums';

/** Argumentos de la tabla del catálogo. */
@ArgsType()
export class FetchCatalogArgs {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /**
   * Sucursal cuya existencia se muestra.
   *
   * Opcional: sin ella la columna de existencia suma todas las sucursales, que
   * es lo que quiere ver el dueño de varias. Con ella, lo que hay en un estante
   * concreto.
   */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  /** Busca por nombre, SKU o código de barras. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  categoryUuid?: string;

  @IsOptional()
  @IsEnum(ProductStatus)
  @Field(() => ProductStatus, { nullable: true })
  status?: ProductStatus;

  /**
   * Solo lo que está por acabarse o agotado.
   *
   * Es el filtro que de verdad se usa: la pregunta del dueño no es "enseñame el
   * catálogo" sino "qué tengo que comprar".
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  lowStock?: boolean;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  @IsInt()
  @Min(1)
  @Max(100)
  @Field(() => Int, { defaultValue: 25 })
  take: number;
}
