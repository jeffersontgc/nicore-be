import { InputType, Field, Float } from '@nestjs/graphql';
import {
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';
import { ExchangeRateSource } from '../../utils/enums';

@InputType()
export class RegisterExchangeRateInput {
  @IsNotEmpty()
  @IsString()
  @Length(3, 3)
  @Field(() => String)
  fromCurrencyCode: string;

  @IsNotEmpty()
  @IsString()
  @Length(3, 3)
  @Field(() => String)
  toCurrencyCode: string;

  /** Cuántas unidades de la moneda destino equivale una de la de origen. */
  @IsPositive()
  @Field(() => Float)
  rate: number;

  @IsNotEmpty()
  @IsISO8601()
  @Field(() => String)
  rateDate: string;

  @IsOptional()
  @IsEnum(ExchangeRateSource)
  @Field(() => ExchangeRateSource, { nullable: true })
  source?: ExchangeRateSource;

  /** Sin tienda, la tasa es global: aplica a todos los negocios. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Field(() => String, { nullable: true })
  notes?: string;
}
