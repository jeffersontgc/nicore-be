import { ArgsType, Field, Int } from '@nestjs/graphql';
import { IsOptional, IsString, IsUUID, Min } from 'class-validator';

/** Filtros de la lista de mora. */
@ArgsType()
export class FetchOverdueArgs {
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number = 1;

  @Min(1)
  @Field(() => Int, { defaultValue: 20 })
  take: number = 20;

  /** Acota la lista a la ruta de un cobrador. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  collectorUuid?: string;

  /**
   * Días mínimos de atraso. Sirve para separar el despiste de la fuga: a los
   * dos días se llama, a los treinta se decide si se suspende.
   */
  @IsOptional()
  @Min(0)
  @Field(() => Int, { nullable: true })
  minDaysOverdue?: number;

  /** Busca por nombre de la tienda. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;
}
