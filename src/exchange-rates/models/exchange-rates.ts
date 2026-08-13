import { ObjectType, Field, Int, Float } from '@nestjs/graphql';
import { ExchangeRateSource } from '../../utils/enums';
import { ExchangeRate } from '../entities/exchange-rate.entity';

@ObjectType()
export class ExchangeRatesPaginated {
  @Field(() => [ExchangeRate]) data: ExchangeRate[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}

/**
 * Tasa resuelta para una fecha. Devuelve además de dónde salió, porque casi
 * nunca hay tasa publicada para la fecha exacta que se pide: los bancos
 * centrales no publican fines de semana ni feriados. Quien factura necesita
 * saber si se le aplicó la tasa del día o la del viernes anterior.
 */
@ObjectType()
export class ResolvedExchangeRate {
  @Field(() => String) fromCurrencyCode: string;
  @Field(() => String) toCurrencyCode: string;
  @Field(() => Float) rate: number;

  /** Fecha solicitada. */
  @Field(() => String) requestedDate: string;

  /** Fecha de la tasa aplicada. Distinta de la solicitada si hubo que buscar atrás. */
  @Field(() => String) effectiveDate: string;

  @Field(() => ExchangeRateSource) source: ExchangeRateSource;

  /** true si la tasa es la del día pedido; false si se arrastró una anterior. */
  @Field(() => Boolean) isExactDate: boolean;

  /** true si se calculó invirtiendo la tasa del par contrario. */
  @Field(() => Boolean) isInverted: boolean;

  /** true si proviene de una tasa propia de la tienda, no de la oficial. */
  @Field(() => Boolean) isStoreRate: boolean;
}

/** Resultado de convertir un importe, con la tasa que se aplicó. */
@ObjectType()
export class CurrencyConversion {
  @Field(() => Float) amount: number;
  @Field(() => Float) convertedAmount: number;
  @Field(() => ResolvedExchangeRate) appliedRate: ResolvedExchangeRate;
}
