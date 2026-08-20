import { Field, Float, InputType, Int } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
} from 'class-validator';

import { CustomerStatus, CustomerType } from '../../utils/enums';

/**
 * Alta de un cliente.
 *
 * Solo el nombre es obligatorio. En una pulpería nadie llena una ficha completa
 * para fiar C$ 200, y un formulario que exige cédula y correo se salta: el
 * cliente acaba anotado como "el de la moto" en un cuaderno.
 */
@InputType()
export class CreateCustomerInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsOptional()
  @IsEnum(CustomerType)
  @Field(() => CustomerType, { nullable: true })
  type?: CustomerType;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  firstname?: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  lastname?: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  businessName?: string;

  /** La cédula. En el fiado es la garantía, así que se pide aunque no obligue. */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  identityDocument?: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  taxId?: string;

  @IsOptional()
  @IsEmail()
  @Field(() => String, { nullable: true })
  email?: string;

  @IsOptional()
  @IsString()
  @Length(1, 30)
  @Field(() => String, { nullable: true })
  phone?: string;

  /** Lista de precios propia. Sin ella se le cobra la de la tienda. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  priceListUuid?: string;

  /** Si se le fía. Apagado, la venta a crédito lo rechaza. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  creditEnabled?: boolean;

  /**
   * Hasta cuánto se le fía.
   *
   * Abre la cuenta con ese límite. Sin él se usa el de la tienda
   * (`store_settings.default_credit_limit`), que existe justo para no tener que
   * decidirlo cliente por cliente.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  creditLimit?: number;

  @IsOptional()
  @IsString()
  @Length(1, 2000)
  @Field(() => String, { nullable: true })
  notes?: string;
}

/** Cambios sobre un cliente. */
@InputType()
export class UpdateCustomerInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  @Field(() => String, { nullable: true })
  firstname?: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  @Field(() => String, { nullable: true })
  lastname?: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  @Field(() => String, { nullable: true })
  businessName?: string;

  @IsOptional()
  @IsString()
  @Length(0, 100)
  @Field(() => String, { nullable: true })
  identityDocument?: string;

  @IsOptional()
  @IsString()
  @Length(0, 100)
  @Field(() => String, { nullable: true })
  taxId?: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  @Field(() => String, { nullable: true })
  email?: string;

  @IsOptional()
  @IsString()
  @Length(0, 30)
  @Field(() => String, { nullable: true })
  phone?: string;

  /** Cadena vacía lo desvincula de su lista de precios. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  priceListUuid?: string;

  /**
   * `BLOCKED` lo saca del punto de venta sin borrarlo.
   *
   * Se bloquea, no se borra: sus ventas y su estado de cuenta siguen
   * existiendo, y un cliente borrado dejaría esas filas apuntando al vacío.
   */
  @IsOptional()
  @IsEnum(CustomerStatus)
  @Field(() => CustomerStatus, { nullable: true })
  status?: CustomerStatus;

  @IsOptional()
  @IsString()
  @Length(0, 2000)
  @Field(() => String, { nullable: true })
  notes?: string;
}

/**
 * Las condiciones de fiado de un cliente.
 *
 * Van aparte de `updateCustomer` porque no las decide quien corrige un teléfono
 * sino el dueño, y porque tocan otra tabla: el interruptor vive en `customers`
 * y el límite en `customer_credit_accounts`.
 */
@InputType()
export class SetCreditTermsInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  customerUuid: string;

  @IsBoolean()
  @Field(() => Boolean)
  creditEnabled: boolean;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  creditLimit?: number;
}

/** Una dirección del cliente. */
@InputType()
export class CustomerAddressInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  customerUuid: string;

  /** "Casa", "Trabajo". */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  label?: string;

  @IsString()
  @Length(1, 1000)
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

  /** La de siempre: la que se propone al hacer un domicilio. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isDefault?: boolean;
}

/**
 * Un abono al fiado.
 *
 * **Se puede abonar en cualquier sucursal**, no solo donde se fió: la cuenta es
 * de la tienda. Por eso la sucursal viaja en la petición — es dónde entra el
 * dinero, no dónde está la deuda.
 */
@InputType()
export class RegisterCreditPaymentInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  customerUuid: string;

  @IsUUID()
  @Field(() => String)
  branchUuid: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Field(() => Float)
  amount: number;

  /**
   * Con qué paga. En efectivo entra a la caja abierta.
   *
   * Es el movimiento que más fácil se pierde: entra plata que no corresponde a
   * ninguna venta del turno, y si no queda registrada el arqueo sale sobrado.
   */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  paymentMethodUuid?: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  reference?: string;

  @IsOptional()
  @IsString()
  @Length(1, 1000)
  @Field(() => String, { nullable: true })
  notes?: string;
}

/**
 * Un ajuste manual del saldo.
 *
 * Es lo que en el cuaderno se hace tachando: "le perdoné los 50" o "me había
 * equivocado al anotar". Va con su propio tipo y exige un motivo, porque un
 * saldo que baja sin que nadie haya pagado tiene que poder explicarse.
 */
@InputType()
export class AdjustCreditInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  customerUuid: string;

  /** Positivo sube la deuda; negativo la baja. */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Field(() => Float)
  amount: number;

  @IsString()
  @Length(4, 1000)
  @Field(() => String)
  reason: string;
}

/** Días de plazo que se le dan a un fiado concreto. */
@InputType()
export class SetCreditDueDateInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** El movimiento de cargo al que se le pone o se le corrige la fecha. */
  @IsUUID()
  @Field(() => String)
  transactionUuid: string;

  /** `YYYY-MM-DD`. Vacío la quita. */
  @IsOptional()
  @IsString()
  @Length(0, 10)
  @Field(() => String, { nullable: true })
  dueDate?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Field(() => Int, { nullable: true })
  days?: number;
}
