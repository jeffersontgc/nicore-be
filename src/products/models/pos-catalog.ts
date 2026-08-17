import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

/**
 * Una variante lista para pintar en la rejilla del punto de venta.
 *
 * Es un modelo propio y no la entidad `ProductVariant`, por lo mismo que
 * `PlatformStoreRow` en el console: lo que el cajero mira no es una variante
 * suelta, es **una variante con su nombre de producto, su categoría, su precio
 * y cuánto queda en esta sucursal**. Devolver la entidad obligaría a pedir tres
 * relaciones por baldosa y a cruzar el saldo por separado, y la rejilla se pinta
 * cuarenta veces por pantalla.
 */
@ObjectType()
export class PosCatalogItem {
  @Field(() => String) variantUuid: string;

  @Field(() => String) productName: string;

  /** Null cuando el producto no tiene variantes con nombre propio. */
  @Field(() => String, { nullable: true }) variantName: string | null;

  @Field(() => String) sku: string;

  @Field(() => String, { nullable: true }) categoryUuid: string | null;

  @Field(() => String) categoryName: string;

  /** Precio de lista. El cajero puede pactar otro al vender. */
  @Field(() => Float) price: number;

  /** Existencia en la sucursal del turno. Negativa si la tienda lo permite. */
  @Field(() => Float) stock: number;

  /** Unidad de venta: `u`, `lb`, `m`. Se imprime junto al precio. */
  @Field(() => String) unit: string;

  /**
   * Si la variante lleva impuesto.
   *
   * La rejilla no lo pinta, pero el ticket sí, y tenerlo aquí evita descubrir
   * al cobrar que el total no era el que se venía sumando.
   */
  @Field(() => Boolean) isTaxed: boolean;
}

/** Respuesta paginada del catálogo del punto de venta. */
@ObjectType()
export class PosCatalogPaginated {
  @Field(() => [PosCatalogItem]) data: PosCatalogItem[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}
