import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

/**
 * Una fila del histórico de tasas.
 *
 * Trae **cuánto cambió respecto de la anterior del mismo par y fuente**, que es
 * la única cifra que hace legible una columna de números casi iguales: 36,62 y
 * 36,64 se distinguen por el `+0,05 %`, no por mirarlos.
 */
@ObjectType()
export class RateRow {
  @Field(() => String) uuid: string;
  @Field(() => String) fromCurrencyCode: string;
  @Field(() => String) toCurrencyCode: string;
  @Field(() => String, { nullable: true }) fromCurrencyName: string | null;
  @Field(() => String, { nullable: true }) toCurrencyName: string | null;
  @Field(() => Float) rate: number;
  @Field(() => Date) rateDate: Date;
  @Field(() => String) source: string;
  @Field(() => String, { nullable: true }) notes: string | null;

  /** true si la puso esta tienda; false si es la publicación global. */
  @Field(() => Boolean) isStoreRate: boolean;
  @Field(() => String, { nullable: true }) storeName: string | null;

  @Field(() => String, { nullable: true }) createdByName: string | null;
  /** Para poder filtrar por quien la registro pulsando su nombre en la fila. */
  @Field(() => String, { nullable: true }) createdByUuid: string | null;
  @Field(() => Date) createdAt: Date;
  @Field(() => Date) updatedAt: Date;

  /** La tasa anterior del mismo par y fuente. */
  @Field(() => Float, { nullable: true }) previousRate: number | null;
  /** Cuánto cambió, en porcentaje. `null` si no hay anterior. */
  @Field(() => Float, { nullable: true }) change: number | null;
  /** Días desde la tasa anterior: dice si la serie tiene huecos. */
  @Field(() => Int, { nullable: true }) daysSincePrevious: number | null;
}

/** El histórico con sus cifras del rango. */
@ObjectType()
export class RatesView {
  @Field(() => [RateRow]) data: RateRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;

  /** Del filtro entero, no de la página. */
  @Field(() => Float, { nullable: true }) minimumRate: number | null;
  @Field(() => Float, { nullable: true }) maximumRate: number | null;
  @Field(() => Float, { nullable: true }) averageRate: number | null;
}

/** Un punto de la serie. */
@ObjectType()
export class RatePoint {
  @Field(() => Date) date: Date;
  @Field(() => Float) rate: number;
  @Field(() => String) source: string;
}

/** Un par con tasa registrada. */
@ObjectType()
export class RatePairRow {
  @Field(() => String) from: string;
  @Field(() => String) to: string;
  @Field(() => String, { nullable: true }) fromName: string | null;
  @Field(() => String, { nullable: true }) toName: string | null;
  @Field(() => Float, { nullable: true }) latestRate: number | null;
  @Field(() => Date, { nullable: true }) latestDate: Date | null;
  @Field(() => Int) rateCount: number;
}

/** Una moneda del catálogo, con lo que la tienda usa de ella. */
@ObjectType()
export class CurrencyRow {
  @Field(() => String) code: string;
  @Field(() => String) name: string;
  @Field(() => String, { nullable: true }) symbol: string | null;
  @Field(() => Int) decimalDigits: number;
  @Field(() => Boolean) isActive: boolean;
  /** true si es la moneda en la que la tienda lleva sus cuentas. */
  @Field(() => Boolean) isStoreCurrency: boolean;
}

/**
 * El resumen de un par.
 *
 * Contesta las cuatro preguntas con las que se abre la pantalla: a cómo está
 * hoy, cuánto se movió, cuál es la brecha entre la oficial y la del negocio, y
 * —la que más importa— si falta registrar la de hoy.
 */
@ObjectType()
export class RateSummary {
  @Field(() => String) from: string;
  @Field(() => String) to: string;

  /** La oficial vigente, con respaldo a la última anterior si falta la de hoy. */
  @Field(() => Float, { nullable: true }) officialRate: number | null;
  @Field(() => Date, { nullable: true }) officialDate: Date | null;
  /** La del negocio de cara al público. */
  @Field(() => Float, { nullable: true }) commercialRate: number | null;
  @Field(() => Date, { nullable: true }) commercialDate: Date | null;

  /**
   * La brecha entre la comercial y la oficial, en porcentaje.
   *
   * Es el margen con el que el negocio cambia, y la cifra que se revisa cuando
   * la moneda se mueve rápido: una brecha que se queda quieta mientras la
   * oficial sube es margen que se está perdiendo.
   */
  @Field(() => Float, { nullable: true }) spread: number | null;

  /** true si nadie registró la tasa de hoy. Es el aviso de la pantalla. */
  @Field(() => Boolean) missingToday: boolean;
  /** Días desde la última tasa registrada. */
  @Field(() => Int, { nullable: true }) daysSinceLast: number | null;

  /** Cuánto cambió la oficial en el rango, en porcentaje. */
  @Field(() => Float, { nullable: true }) changeInRange: number | null;
  @Field(() => Float, { nullable: true }) minimumRate: number | null;
  @Field(() => Float, { nullable: true }) maximumRate: number | null;
  @Field(() => Float, { nullable: true }) averageRate: number | null;

  /** La serie para el gráfico, de la más vieja a la más nueva. */
  @Field(() => [RatePoint]) series: RatePoint[];
}
