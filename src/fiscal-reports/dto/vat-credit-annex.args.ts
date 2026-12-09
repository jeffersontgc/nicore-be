import { ArgsType, Field, Int } from '@nestjs/graphql';
import { IsInt, IsUUID, Max, Min } from 'class-validator';

/** Mes del anexo Crédito Fiscal IVA de una tienda. */
@ArgsType()
export class VatCreditAnnexArgs {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsInt()
  @Min(2000)
  @Max(2100)
  @Field(() => Int)
  year: number;

  @IsInt()
  @Min(1)
  @Max(12)
  @Field(() => Int)
  month: number;
}
