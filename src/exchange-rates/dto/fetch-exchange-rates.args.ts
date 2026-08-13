import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
} from 'class-validator';
import { ExchangeRateSource } from '../../utils/enums';

@ArgsType()
export class FetchExchangeRatesArgs {
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number = 1;

  @Min(1)
  @Field(() => Int, { defaultValue: 20 })
  take: number = 20;

  @IsOptional()
  @IsString()
  @Length(3, 3)
  @Field(() => String, { nullable: true })
  fromCurrencyCode?: string;

  @IsOptional()
  @IsString()
  @Length(3, 3)
  @Field(() => String, { nullable: true })
  toCurrencyCode?: string;

  /** Sin este filtro se devuelven tanto las tasas globales como las de tienda. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  @IsOptional()
  @IsEnum(ExchangeRateSource)
  @Field(() => ExchangeRateSource, { nullable: true })
  source?: ExchangeRateSource;

  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  dateFrom?: string;

  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  dateTo?: string;
}
