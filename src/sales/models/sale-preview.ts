import { Field, Float, ObjectType } from '@nestjs/graphql';

/** Una línea de la vista previa, con el impuesto ya resuelto. */
@ObjectType()
export class SalePreviewLine {
  @Field(() => String) variantUuid: string;

  @Field(() => Float) quantity: number;

  @Field(() => Float) subtotal: number;

  @Field(() => Float) taxAmount: number;

  @Field(() => Float) total: number;
}

/**
 * Los totales que cobraría `createSale` con este mismo carrito.
 *
 * Salen del mismo cálculo que el cobro, así que la pantalla del POS no tiene
 * que reimplementar impuestos, prorrateo ni redondeo. No escribe nada.
 */
@ObjectType()
export class SalePreview {
  @Field(() => Float) subtotal: number;

  @Field(() => Float) discountTotal: number;

  @Field(() => Float) taxTotal: number;

  @Field(() => Float) total: number;

  @Field(() => [SalePreviewLine]) lines: SalePreviewLine[];
}
