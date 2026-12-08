import { Field, Float, InputType } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { DiscountType } from '../../utils/enums';

/** Una línea del carrito. */
@InputType()
export class SaleItemInput {
  @IsUUID()
  @Field(() => String)
  variantUuid: string;

  /** Tres decimales: se vende 1,5 lb de arroz. */
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Field(() => Float)
  quantity: number;

  /**
   * Precio de venta pactado para esta línea.
   *
   * Opcional: si no viene, manda el del catálogo. Se acepta porque en el
   * mostrador se negocia, pero **el servidor no confía en él para nada más**:
   * el total lo recalcula él con este precio, nunca con un total que mande el
   * cliente.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  unitPrice?: number;

  /** Descuento de la línea, en dinero. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  discountAmount?: number;
}

/** Un pago de la venta. Pueden ser varios: mitad efectivo, mitad tarjeta. */
@InputType()
export class SalePaymentInput {
  @IsUUID()
  @Field(() => String)
  paymentMethodUuid: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Field(() => Float)
  amount: number;

  /** Número de autorización, de transferencia o de cheque. */
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Field(() => String, { nullable: true })
  reference?: string;
}

/** Descuento sobre el total de la venta. */
@InputType()
export class SaleDiscountInput {
  @IsEnum(DiscountType)
  @Field(() => DiscountType)
  discountType: DiscountType;

  /** Porcentaje (0–100) o monto en la moneda de la tienda. */
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Field(() => Float)
  value: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Field(() => String, { nullable: true })
  description?: string;
}

/**
 * Cobro de una venta del punto de venta.
 *
 * **El cliente manda qué se vendió y cómo se pagó; los totales los calcula el
 * servidor.** No es desconfianza gratuita: el precio, el impuesto y el
 * descuento tienen reglas —impuesto por variante, precio inclusivo, tope del
 * descuento— y si el total llegara hecho, esas reglas vivirían en dos sitios y
 * un día dejarían de coincidir. Ver docs/taxes.md.
 */
@InputType()
export class CreateSaleInput {
  /** Lo lee TenantGuard para verificar el alcance antes de llegar al servicio. */
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  branchUuid: string;

  /** Obligatorio para fiar: sin nombre no hay a quién cobrarle después. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  customerUuid?: string;

  /** Tope de 200 líneas: por encima de eso no es una venta de mostrador. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => SaleItemInput)
  @Field(() => [SaleItemInput])
  items: SaleItemInput[];

  /** Vacío en una venta enteramente fiada. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => SalePaymentInput)
  @Field(() => [SalePaymentInput], { nullable: true })
  payments?: SalePaymentInput[];

  @IsOptional()
  @ValidateNested()
  @Type(() => SaleDiscountInput)
  @Field(() => SaleDiscountInput, { nullable: true })
  discount?: SaleDiscountInput;

  /**
   * Lo que queda a crédito.
   *
   * Se manda explícito en vez de deducirlo de lo que falta para el total: fiar
   * es una decisión, no el resto de una resta. Si no cuadra con el total menos
   * lo pagado, el servidor lo rechaza.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  creditAmount?: number;

  /** Cuándo se espera el pago del fiado. Opcional: en la pulpería es "cuando cobre". */
  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  creditDueDate?: string;

  /**
   * El dueño autorizó pasar del límite de crédito.
   *
   * Viaja explícito para que quede la huella de que alguien tomó la decisión.
   * Ver docs/store-credit.md, sección 5.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  overLimitApproved?: boolean;

  /**
   * Pide factura (serie y consecutivo propios de la sucursal) en vez de ticket.
   * `parkSale` lo ignora: una venta pausada no tiene comprobante.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  issueInvoice?: boolean;

  /** RUC del cliente para el crédito fiscal. Se normaliza y se valida. */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Field(() => String, { nullable: true })
  customerTaxId?: string;

  /** Nombre o razón social del cliente en el comprobante. */
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Field(() => String, { nullable: true })
  customerName?: string;

  /** Nota que sale en el ticket. */
  @IsOptional()
  @IsString()
  @MaxLength(240)
  @Field(() => String, { nullable: true })
  notes?: string;
}

/** Anulación de una venta ya registrada. */
@InputType()
export class CancelSaleInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  /**
   * Obligatorio y con mínimo real.
   *
   * Una venta anulada sin motivo es un agujero en la caja que nadie puede
   * explicar después.
   */
  @IsString()
  @MaxLength(500)
  @Field(() => String)
  reason: string;
}
