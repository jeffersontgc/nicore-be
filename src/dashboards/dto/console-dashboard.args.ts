import { ArgsType, Field, Int } from '@nestjs/graphql';
import { IsDate, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Rango de la sub-página de cobranza.
 *
 * Ambos extremos son opcionales: sin ellos se usa el mes en curso, que es lo
 * que se quiere ver el 90% de las veces.
 */
@ArgsType()
export class ConsoleCollectionsArgs {
  @IsOptional()
  @IsDate()
  @Type(() => Date)
  @Field(() => Date, { nullable: true })
  from?: Date;

  @IsOptional()
  @IsDate()
  @Type(() => Date)
  @Field(() => Date, { nullable: true })
  to?: Date;
}

@ArgsType()
export class ConsoleGrowthArgs {
  /** Meses hacia atrás, contando el actual. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(36)
  @Field(() => Int, { defaultValue: 12 })
  months: number;
}

@ArgsType()
export class TrialsEndingArgs {
  /** Ventana en días. Con 7 se ve la semana que hay que atender. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  @Field(() => Int, { defaultValue: 7 })
  days: number;
}
