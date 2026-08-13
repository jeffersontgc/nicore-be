import { ArgsType, Field, Int } from '@nestjs/graphql';
import { IsEnum, IsISO8601, IsOptional, Min } from 'class-validator';

import { ChargeStatus } from '../../utils/enums';

/** Filtros del estado de cuenta de una tienda. */
@ArgsType()
export class FetchChargesArgs {
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number = 1;

  @Min(1)
  @Field(() => Int, { defaultValue: 20 })
  take: number = 20;

  @IsOptional()
  @IsEnum(ChargeStatus)
  @Field(() => ChargeStatus, { nullable: true })
  status?: ChargeStatus;

  /** Acota por fecha de vencimiento, no por emisión. */
  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  dateFrom?: string;

  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  dateTo?: string;
}
