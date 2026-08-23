import {
  Field,
  Float,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';

/** Qué es lo que se encontró. Decide el icono, el grupo y a dónde lleva. */
export enum SearchKind {
  PRODUCT = 'PRODUCT',
  CUSTOMER = 'CUSTOMER',
  SALE = 'SALE',
  SALE_RETURN = 'SALE_RETURN',
  PURCHASE = 'PURCHASE',
  EXPENSE = 'EXPENSE',
  DELIVERY = 'DELIVERY',
  SUPPLIER = 'SUPPLIER',
  EMPLOYEE = 'EMPLOYEE',
  JOURNAL_ENTRY = 'JOURNAL_ENTRY',
  ACCOUNT = 'ACCOUNT',
}

registerEnumType(SearchKind, { name: 'SearchKind' });

/**
 * Una cosa encontrada.
 *
 * Plano y con las mismas columnas para todos los orígenes: la pantalla pinta
 * una lista, no once listas distintas, y un modelo por tipo obligaría a la
 * paleta a saber de once formas para enseñar siempre lo mismo —un título, una
 * línea debajo y a dónde va—.
 */
@ObjectType()
export class SearchHit {
  @Field(() => SearchKind) kind: SearchKind;

  @Field(() => String) uuid: string;

  /** La línea principal: el nombre, el número de documento. */
  @Field(() => String) label: string;

  /** La de debajo: el cliente, la fecha, el SKU. Lo que desambigua. */
  @Field(() => String, { nullable: true }) detail?: string | null;

  /** A la derecha: un importe, una existencia. Puede no haber. */
  @Field(() => String, { nullable: true }) extra?: string | null;

  /**
   * A dónde lleva pulsar Enter.
   *
   * La arma el servidor y no la pantalla. Es lo que evita que la paleta tenga
   * que saberse las rutas de once módulos y que se rompa en silencio el día que
   * una cambie: si la ruta vive donde vive el dato, se mueven juntos.
   */
  @Field(() => String) href: string;

  /**
   * Qué tan bien casa, de 0 a 100.
   *
   * Lo calcula SQL: exacto vale más que empieza-por, y empieza-por más que
   * contiene. Sin esto, buscar «274» devolvería la venta V-000274 en el puesto
   * nueve, detrás de ocho asientos que casualmente llevan 274 dentro.
   */
  @Field(() => Int) rank: number;
}

/** Lo que devuelve una búsqueda. */
@ObjectType()
export class SearchResults {
  @Field(() => [SearchHit]) hits: SearchHit[];

  /** Cuánto tardó la consulta, en milisegundos. Para poder vigilarlo. */
  @Field(() => Float) tookMs: number;
}
