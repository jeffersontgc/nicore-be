import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

import { DocumentType, SaleStatus } from '../../utils/enums';

/**
 * Lo que el punto de venta necesita en el instante en que se cobra.
 *
 * **Es la única mutación del backend que no devuelve `SuccessResponse`**, y la
 * excepción está pensada: apenas se cobra hay que imprimir el ticket y decir el
 * vuelto en voz alta. Devolver solo el uuid obligaría a una segunda consulta
 * justo en el momento de más prisa del día, con el cliente esperando el cambio.
 *
 * Lleva lo que se imprime y nada más. El detalle completo de la venta sigue
 * saliendo de `sale(uuid)`.
 */
@ObjectType()
export class SaleReceipt {
  @Field(() => String) uuid: string;

  /** Número correlativo de la sucursal, ya formateado. */
  @Field(() => String) saleNumber: string;

  @Field(() => SaleStatus) status: SaleStatus;

  /** `INVOICE` si se emitió factura; en una venta pausada siempre `RECEIPT`. */
  @Field(() => DocumentType) documentType: DocumentType;

  /** Copia del cliente escrita en la venta; null si no hay. */
  @Field(() => String, { nullable: true }) customerName: string | null;

  /** RUC normalizado del cliente; null si no hay. */
  @Field(() => String, { nullable: true }) customerTaxId: string | null;

  @Field(() => Float) subtotal: number;

  @Field(() => Float) discountTotal: number;

  /** Cero, y no se imprime, si la tienda no traslada impuesto. */
  @Field(() => Float) taxTotal: number;

  @Field(() => Float) total: number;

  /** Lo que se pagó en el mostrador. */
  @Field(() => Float) paidTotal: number;

  /** Lo que quedó fiado. No entra a la caja. */
  @Field(() => Float) creditAmount: number;

  /** Vuelto a entregar. */
  @Field(() => Float) changeTotal: number;

  @Field(() => Int) itemCount: number;

  @Field(() => Date, { nullable: true }) completedAt: Date | null;

  /** Turno en el que quedó registrada. Null en una venta pausada. */
  @Field(() => String, { nullable: true }) cashSessionUuid: string | null;

  /**
   * Saldo del cliente después de fiarle.
   *
   * Se devuelve para poder decírselo en el momento —"con esto ya debe
   * C$1.750"— sin tener que abrir su cuenta.
   */
  @Field(() => Float, { nullable: true }) customerBalance: number | null;
}
