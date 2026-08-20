import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

import { ProductStatus, ProductType } from '../../utils/enums';

/**
 * Una fila de la tabla del catálogo.
 *
 * Es un tipo plano y no el `Product` con sus relaciones a propósito: la tabla
 * necesita de cada producto su categoría, cuántas variantes tiene, entre qué
 * precios se mueve y cuánto queda en total. Pedirlo con relaciones trae el
 * producto entero por fila y obliga a una consulta más por el saldo — con
 * doscientos productos son cuatrocientos viajes para pintar una tabla.
 */
@ObjectType()
export class CatalogProductRow {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => ProductStatus) status: ProductStatus;
  @Field(() => ProductType) productType: ProductType;

  @Field(() => String, { nullable: true }) categoryUuid: string | null;
  @Field(() => String, { nullable: true }) categoryName: string | null;
  @Field(() => String, { nullable: true }) brandName: string | null;

  /** Cuántas variantes activas tiene. Uno es el caso corriente. */
  @Field(() => Int) variantCount: number;

  /** SKU de la variante, cuando hay una sola. Con varias no hay uno que valga. */
  @Field(() => String, { nullable: true }) sku: string | null;

  @Field(() => Float) minPrice: number;
  @Field(() => Float) maxPrice: number;

  /** Existencia sumada de todas sus variantes en la sucursal consultada. */
  @Field(() => Float) stock: number;

  /** Cuántos códigos de barras tiene el producto entero. */
  @Field(() => Int) barcodeCount: number;

  @Field(() => Date) createdAt: Date;
}

@ObjectType()
export class CatalogProductsPaginated {
  @Field(() => [CatalogProductRow]) data: CatalogProductRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}

/**
 * La existencia de una variante en una sucursal.
 *
 * Va por sucursal y no sumada porque es la pregunta real del detalle: no
 * "cuántos hay" sino "cuántos hay **dónde**". Con dos sucursales, un total de
 * doce no dice si se puede vender en la que atiende el cliente.
 */
@ObjectType()
export class VariantStockRow {
  @Field(() => String) variantUuid: string;
  @Field(() => String) branchUuid: string;
  @Field(() => String) branchName: string;
  @Field(() => Float) quantity: number;
  @Field(() => Float) reservedQuantity: number;
}
