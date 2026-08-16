import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PlatformPaymentMethod } from '../../utils/enums';

/**
 * Argumentos del listado de pagos cobrados.
 *
 * `collectionSummary` da los totales del período; esto da las filas. Las dos
 * cosas hacen falta: el total dice cuánto entró y el listado, de quién — que
 * es lo que se mira cuando un cliente discute si pagó.
 */
@ArgsType()
export class FetchPaymentsArgs {
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number = 1;

  @IsInt()
  @Min(1)
  @Max(100)
  @Field(() => Int, { defaultValue: 20 })
  take: number = 20;

  /** Busca por nombre de tienda o número de recibo. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Field(() => String, { nullable: true })
  search?: string;

  @IsOptional()
  @IsEnum(PlatformPaymentMethod)
  @Field(() => PlatformPaymentMethod, { nullable: true })
  method?: PlatformPaymentMethod;

  /**
   * Rango sobre `paid_at`: aquí lo que importa es cuándo entró la plata, no
   * qué período cubría el cargo (ver `dashboards.md`).
   */
  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  dateFrom?: string;

  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  dateTo?: string;
}
