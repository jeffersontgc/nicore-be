import { Field, Float, InputType } from '@nestjs/graphql';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import { DeliveryPaymentStatus, DeliveryType } from '../../utils/enums';

/** Un artículo que va en la entrega. */
@InputType()
export class DeliveryLineInput {
  @IsUUID()
  @Field(() => String)
  variantUuid: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Field(() => Float)
  quantity: number;

  /**
   * La línea de la venta de la que sale.
   *
   * Sirve para poder decir qué parte del pedido va en este viaje cuando una
   * venta se despacha en dos: sin ella, dos entregas del mismo producto no se
   * distinguen.
   */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  saleItemUuid?: string;
}

/** Dónde se entrega. */
@InputType()
export class DeliveryAddressInput {
  @IsString()
  @Length(1, 255)
  @Field(() => String)
  recipientName: string;

  /**
   * A quién se le llama al llegar.
   *
   * Es el dato que más se usa del reparto entero: casi ninguna dirección de
   * barrio se encuentra sin llamar antes.
   */
  @IsOptional()
  @IsString()
  @Length(1, 30)
  @Field(() => String, { nullable: true })
  recipientPhone?: string;

  @IsString()
  @Length(1, 2000)
  @Field(() => String)
  address: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  city?: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  state?: string;

  /** "Portón verde, frente a la pulpería". Es cómo se encuentra de verdad. */
  @IsOptional()
  @IsString()
  @Length(1, 2000)
  @Field(() => String, { nullable: true })
  reference?: string;

  @IsOptional()
  @IsLatitude()
  @Field(() => Float, { nullable: true })
  latitude?: number;

  @IsOptional()
  @IsLongitude()
  @Field(() => Float, { nullable: true })
  longitude?: number;
}

/**
 * Alta de una entrega.
 *
 * Puede nacer **de una venta** o **sin venta**. Lo segundo no es un caso raro:
 * el cliente llama, se le manda la mercadería y se factura cuando el
 * repartidor vuelve con la plata. Obligar a que exista la venta primero
 * dejaría ese reparto sin registrar en el sistema.
 */
@InputType()
export class CreateDeliveryInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  branchUuid: string;

  /** La venta que se despacha. Con ella, las líneas se toman de la venta. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  saleUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  customerUuid?: string;

  /** `PICKUP` no lleva dirección: el cliente viene. */
  @IsOptional()
  @IsEnum(DeliveryType)
  @Field(() => DeliveryType, { nullable: true })
  type?: DeliveryType;

  /**
   * Cómo se cobra.
   *
   * `COD` es contra entrega: el repartidor vuelve con la plata, y hasta
   * entonces la venta queda fiada al cliente.
   */
  @IsOptional()
  @IsEnum(DeliveryPaymentStatus)
  @Field(() => DeliveryPaymentStatus, { nullable: true })
  paymentStatus?: DeliveryPaymentStatus;

  /** Para cuándo se prometió. De aquí sale la lista de atrasadas. */
  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  scheduledAt?: string;

  /** Quién la lleva. Se puede asignar después. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  courierUuid?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => DeliveryAddressInput)
  @Field(() => DeliveryAddressInput, { nullable: true })
  address?: DeliveryAddressInput;

  /** Sin venta, las líneas se escriben a mano. Con venta, se pueden recortar. */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DeliveryLineInput)
  @Field(() => [DeliveryLineInput], { nullable: true })
  lines?: DeliveryLineInput[];

  @IsOptional()
  @IsString()
  @Length(1, 2000)
  @Field(() => String, { nullable: true })
  notes?: string;
}

/** Cambios sobre una entrega que todavía no salió. */
@InputType()
export class UpdateDeliveryInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsOptional()
  @IsEnum(DeliveryType)
  @Field(() => DeliveryType, { nullable: true })
  type?: DeliveryType;

  @IsOptional()
  @IsEnum(DeliveryPaymentStatus)
  @Field(() => DeliveryPaymentStatus, { nullable: true })
  paymentStatus?: DeliveryPaymentStatus;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  scheduledAt?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => DeliveryAddressInput)
  @Field(() => DeliveryAddressInput, { nullable: true })
  address?: DeliveryAddressInput;

  @IsOptional()
  @IsString()
  @Length(0, 2000)
  @Field(() => String, { nullable: true })
  notes?: string;
}

/**
 * Mover la entrega al siguiente estado.
 *
 * Una sola mutación para todo el recorrido y no una por paso: el paso legal lo
 * decide el servidor a partir del estado actual y del tipo, y repartir esa
 * regla en seis mutaciones es repartirla en seis sitios donde puede quedar
 * distinta.
 */
@InputType()
export class AdvanceDeliveryInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  /** El estado al que se pasa. Se valida contra el actual. */
  @IsString()
  @Length(1, 30)
  @Field(() => String)
  status: string;

  /** Obligatorio al fallar o cancelar: sin motivo no se puede aprender nada. */
  @IsOptional()
  @IsString()
  @Length(1, 1000)
  @Field(() => String, { nullable: true })
  reason?: string;
}

/** Quién la lleva. */
@InputType()
export class AssignCourierInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  /** Vacío la deja sin asignar. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  courierUuid?: string;
}

/** Cambiar la fecha prometida. */
@InputType()
export class RescheduleDeliveryInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsDateString()
  @Field(() => String)
  scheduledAt: string;

  /** Por qué se movió. Queda en el historial. */
  @IsOptional()
  @IsString()
  @Length(1, 1000)
  @Field(() => String, { nullable: true })
  reason?: string;
}

/**
 * El repartidor volvió con la plata.
 *
 * Marca la entrega como cobrada y, si la venta había quedado fiada al cliente,
 * **registra el abono por el camino de siempre**: baja el saldo del cliente y
 * mete el efectivo en la caja abierta. No hay una segunda vía para que entre
 * dinero — dos vías serían dos verdades sobre el mismo billete.
 */
@InputType()
export class CollectDeliveryInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  /** Cuánto trajo. Vacío es todo lo que la venta dejó a deber. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Field(() => Float, { nullable: true })
  amount?: number;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  paymentMethodUuid?: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  reference?: string;
}
