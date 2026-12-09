import { Field, Float, InputType } from '@nestjs/graphql';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import { IrWithholdingInput } from '../../ir-withholdings/dto/ir-withholding.input';
import { MAX_VAT_ROUNDING_ADJUSTMENT } from '../../stores/fiscal/purchase-vat.rules';

/* ─── Orden de compra ──────────────────────────────────────────────────── */

/** Una línea de lo que se le pide al proveedor. */
@InputType()
export class OrderLineInput {
  @IsUUID()
  @Field(() => String)
  variantUuid: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Field(() => Float)
  quantity: number;

  /**
   * Lo que se espera pagar por unidad.
   *
   * Si no viene se usa el último costo conocido de la variante. Es una
   * estimación: el costo que manda es el de la recepción, porque el proveedor
   * cambia el precio entre el pedido y la entrega más veces de las que avisa.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  unitCost?: number;
}

/**
 * Un pedido a un proveedor.
 *
 * Nace en borrador y **no mueve nada**: es una intención. La mercadería entra
 * al recibirla y la deuda nace con la factura.
 */
@InputType()
export class CreatePurchaseOrderInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  branchUuid: string;

  @IsUUID()
  @Field(() => String)
  supplierUuid: string;

  /** Cuándo se espera que llegue. Es lo que ordena la lista de pendientes. */
  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  expectedDate?: string;

  /** El número que le da el proveedor a este pedido, si lo da. */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  supplierReference?: string;

  @IsOptional()
  @IsString()
  @Length(1, 2000)
  @Field(() => String, { nullable: true })
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => OrderLineInput)
  @Field(() => [OrderLineInput])
  lines: OrderLineInput[];
}

/* ─── Recepción ────────────────────────────────────────────────────────── */

/** Lo que de verdad llegó de cada línea, y a qué costo. */
@InputType()
export class ReceiptLineInput {
  @IsUUID()
  @Field(() => String)
  variantUuid: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Field(() => Float)
  quantity: number;

  /**
   * El costo real de esta entrega.
   *
   * **Es el que manda**, no el del pedido: el proveedor sube el precio entre
   * que se pide y se entrega, y guardar el estimado haría que la utilidad de
   * todo lo que se venda de ese lote saliera mal.
   */
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Field(() => Float)
  unitCost: number;

  /** Lote del proveedor, para lo que se rastrea. */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  batchNumber?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  expirationDate?: string;

  @IsOptional()
  @IsString()
  @Length(1, 500)
  @Field(() => String, { nullable: true })
  notes?: string;
}

/**
 * La entrada de mercadería.
 *
 * Es el paso que **mueve el inventario y actualiza el costo**. Puede venir de
 * un pedido o no: media compra de pulpería es alguien que llega con la
 * camioneta sin que nadie haya pedido nada.
 */
@InputType()
export class ReceivePurchaseInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  branchUuid: string;

  @IsUUID()
  @Field(() => String)
  supplierUuid: string;

  /** El pedido que se está recibiendo, si lo hay. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  orderUuid?: string;

  /** El número de la remisión o guía del proveedor. */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  deliveryReference?: string;

  @IsOptional()
  @IsString()
  @Length(1, 2000)
  @Field(() => String, { nullable: true })
  notes?: string;

  /**
   * Si el costo de compra pasa a ser el costo del producto en el catálogo.
   *
   * Por defecto sí: es lo que se espera cuando cambia el precio del proveedor.
   * Se puede apagar para una compra puntual más cara que no debería mover el
   * margen de referencia de todo el catálogo.
   */
  @IsOptional()
  @Field(() => Boolean, { nullable: true })
  updateCatalogCost?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ReceiptLineInput)
  @Field(() => [ReceiptLineInput])
  lines: ReceiptLineInput[];
}

/* ─── Factura ──────────────────────────────────────────────────────────── */

/** Una línea facturada. */
@InputType()
export class InvoiceLineInput {
  @IsUUID()
  @Field(() => String)
  variantUuid: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Field(() => Float)
  quantity: number;

  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Field(() => Float)
  unitCost: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  discountAmount?: number;

  /**
   * Impuestos del catálogo que lleva la línea (IVA sobre la base sin IVA).
   *
   * Omitido = los impuestos activos de la variante (ninguno si el proveedor es
   * de cuota fija); `[]` = sin impuesto. Máximo 5, sin repetir.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  @Field(() => [String], { nullable: true })
  taxUuids?: string[];
}

/**
 * La factura del proveedor.
 *
 * Es el paso que **crea la deuda**. Va aparte de la recepción porque son dos
 * hechos distintos y no siempre coinciden: la mercadería llega el martes y la
 * factura el viernes, y a veces una factura cubre tres entregas.
 *
 * **No mueve inventario.** Eso ya pasó cuando llegó la mercadería; volver a
 * moverlo aquí duplicaría la existencia.
 */
@InputType()
export class CreatePurchaseInvoiceInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  branchUuid: string;

  @IsUUID()
  @Field(() => String)
  supplierUuid: string;

  /** La recepción que factura, si viene de una. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  receiptUuid?: string;

  /** El número que trae el papel. Es por el que va a preguntar el proveedor. */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  supplierInvoiceNumber?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  purchaseDate?: string;

  /** Fecha de emisión del papel (YYYY-MM-DD). Omitida = `purchaseDate`. */
  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  supplierInvoiceDate?: string;

  /**
   * Ajuste de redondeo del IVA para cuadrar con el papel, entre -1,00 y 1,00.
   * Se suma al impuesto gravado de mayor monto.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-MAX_VAT_ROUNDING_ADJUSTMENT)
  @Max(MAX_VAT_ROUNDING_ADJUSTMENT)
  @Field(() => Float, { nullable: true })
  taxAdjustment?: number;

  /**
   * Cuándo hay que pagarla.
   *
   * Si no viene se calcula con los días de plazo del proveedor. Es lo que
   * ordena la lista de lo que hay que pagar esta semana.
   */
  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  dueDate?: string;

  /** Lo que se paga en el acto. El resto queda debiéndose. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  paidNow?: number;

  /** Con qué se pagó ese monto. En efectivo sale de la caja abierta. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  paymentMethodUuid?: string;

  /**
   * Retención IR en la fuente. Nulo = no retener. Se calcula en el servidor
   * sobre la base sin IVA; ver `IrWithholdingInput`.
   */
  @IsOptional()
  @ValidateNested()
  @Type(() => IrWithholdingInput)
  @Field(() => IrWithholdingInput, { nullable: true })
  irWithholding?: IrWithholdingInput;

  @IsOptional()
  @IsString()
  @Length(1, 2000)
  @Field(() => String, { nullable: true })
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => InvoiceLineInput)
  @Field(() => [InvoiceLineInput])
  lines: InvoiceLineInput[];
}

/* ─── Pago ─────────────────────────────────────────────────────────────── */

/** Un pago a cuenta de una factura de compra. */
@InputType()
export class PayPurchaseInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  // 0 solo vale junto a `irWithholding` (registrar la retención sin pagar);
  // el servicio rechaza amount < 0.01 cuando no viene retención.
  @Min(0)
  @Field(() => Float)
  amount: number;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  paymentMethodUuid?: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  reference?: string;

  /**
   * Retención IR en la fuente. Nulo = no retener. Se calcula en el servidor
   * sobre la base sin IVA; ver `IrWithholdingInput`.
   */
  @IsOptional()
  @ValidateNested()
  @Type(() => IrWithholdingInput)
  @Field(() => IrWithholdingInput, { nullable: true })
  irWithholding?: IrWithholdingInput;
}

/* ─── Devolución ───────────────────────────────────────────────────────── */

/** Una línea que se le devuelve al proveedor. */
@InputType()
export class ReturnLineInput {
  @IsUUID()
  @Field(() => String)
  variantUuid: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Field(() => Float)
  quantity: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  unitCost?: number;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  reason?: string;
}

/**
 * Lo que se le devuelve al proveedor.
 *
 * Saca la mercadería del inventario y **baja la deuda**: no es un pago, es
 * mercadería que se va. El estado de cuenta lo distingue con su propio tipo.
 */
@InputType()
export class CreatePurchaseReturnInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  branchUuid: string;

  @IsUUID()
  @Field(() => String)
  supplierUuid: string;

  /** La factura de la que sale, si se sabe cuál. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  purchaseUuid?: string;

  @IsString()
  @Length(4, 2000)
  @Field(() => String)
  reason: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ReturnLineInput)
  @Field(() => [ReturnLineInput])
  lines: ReturnLineInput[];
}
