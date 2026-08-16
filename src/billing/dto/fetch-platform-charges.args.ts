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
import { ChargeStatus } from '../../utils/enums';

/**
 * Argumentos del listado global de cargos.
 *
 * Es el de `/cobranza`: todos los cargos del período, de todas las tiendas.
 * `storeCharges` responde otra pregunta —el estado de cuenta de una tienda— y
 * por eso sigue existiendo aparte.
 */
@ArgsType()
export class FetchPlatformChargesArgs {
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number = 1;

  /** Con techo: sin él, un `take` enorme materializa la tabla entera. */
  @IsInt()
  @Min(1)
  @Max(100)
  @Field(() => Int, { defaultValue: 20 })
  take: number = 20;

  /** Busca por nombre de la tienda. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Field(() => String, { nullable: true })
  search?: string;

  @IsOptional()
  @IsEnum(ChargeStatus)
  @Field(() => ChargeStatus, { nullable: true })
  status?: ChargeStatus;

  /**
   * Rango sobre `period_start`, no sobre la fecha de pago: lo que se lista son
   * los cargos de un período, y un cargo de julio cobrado en agosto sigue
   * siendo de julio.
   */
  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  dateFrom?: string;

  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  dateTo?: string;

  /**
   * Solo los que ya vencieron y siguen con saldo. Es el atajo a la pregunta
   * "¿a quién hay que cobrarle?" sin salir del listado.
   */
  @IsOptional()
  @Field(() => Boolean, { nullable: true })
  onlyOverdue?: boolean;
}
