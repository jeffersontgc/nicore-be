import { ArgsType, Field, Int, registerEnumType } from '@nestjs/graphql';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
} from 'class-validator';

/**
 * De quién es la tasa.
 *
 * La publicación del banco central no es de nadie: sirve a todas las tiendas y
 * vive sin `store_id`. La tasa con la que un negocio opera de cara al público sí
 * es suya. Mezclarlas en una sola lista hace imposible contestar "¿cuál estoy
 * usando yo?", que es la pregunta de esta pantalla.
 */
export enum RateScope {
  /** Las dos, con la de la tienda marcada. */
  ALL = 'ALL',
  /** Solo la publicación oficial, sin tienda. */
  GLOBAL = 'GLOBAL',
  /** Solo las que puso esta tienda. */
  STORE = 'STORE',
}

registerEnumType(RateScope, { name: 'RateScope' });

/** Cómo se ordena el histórico. */
export enum RateOrder {
  /** Lo más reciente primero. Es como se revisa el histórico. */
  RECENT = 'RECENT',
  /** De la más vieja a la más nueva, para leer la serie en orden. */
  OLDEST = 'OLDEST',
  /** Por valor, para encontrar el pico y el piso del rango. */
  RATE = 'RATE',
}

registerEnumType(RateOrder, { name: 'RateOrder' });

/**
 * Los filtros del histórico de tasas.
 *
 * El córdoba se desliza todos los días contra el dólar, así que el histórico se
 * consulta de tres maneras: "¿a cómo está hoy?", "¿a cómo estaba el 12?" y
 * "¿cuánto se movió este mes?". Cada una es un cruce de par, fuente, alcance y
 * rango.
 */
@ArgsType()
export class FetchRatesViewArgs {
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 30 })
  take: number;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  /** El par. Sin él, todos los pares que la tienda tenga registrados. */
  @IsOptional()
  @IsString()
  @Length(3, 3)
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsString()
  @Length(3, 3)
  @Field(() => String, { nullable: true })
  to?: string;

  /** Varias fuentes a la vez: la oficial y la comercial se comparan juntas. */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Field(() => [String], { nullable: true })
  sources?: string[];

  @IsOptional()
  @IsEnum(RateScope)
  @Field(() => RateScope, { nullable: true })
  scope?: RateScope;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  fromDate?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  toDate?: string;

  /** Quién la registró. Para revisar quién tecleó qué. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  createdByUuid?: string;

  /** Busca en las notas: es donde queda por qué esa tasa era distinta. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  @IsOptional()
  @IsEnum(RateOrder)
  @Field(() => RateOrder, { nullable: true })
  order?: RateOrder;
}

/** El resumen de un par: a cómo está, cuánto se movió y la serie. */
@ArgsType()
export class FetchRateSummaryArgs {
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  @IsString()
  @Length(3, 3)
  @Field(() => String)
  from: string;

  @IsString()
  @Length(3, 3)
  @Field(() => String)
  to: string;

  /**
   * Cuántos días de serie.
   *
   * Treinta por omisión: es el mes que se compara, y con menos la línea no
   * enseña la tendencia que hace útil el gráfico.
   */
  @IsOptional()
  @IsInt()
  @Min(2)
  @Field(() => Int, { nullable: true })
  days?: number;
}
