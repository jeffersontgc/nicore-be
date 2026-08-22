import { Field, InputType } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';

import { PaymentMethodType } from '../../utils/enums';

/**
 * Las formas de cobro de la tienda.
 *
 * **No lleva `allowsChange`** aunque la columna exista: el vuelto ya lo decide
 * el tipo en el punto de venta —solo el efectivo lo da, y un pago con tarjeta
 * por encima del total es un cobro mal hecho, no un vuelto—. Un interruptor que
 * duplica una regla ya escrita solo sirve para que las dos digan cosas
 * distintas algún día.
 */
@InputType()
export class CreatePaymentMethodInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsString()
  @Length(2, 100)
  @Field(() => String)
  name: string;

  @IsString()
  @Length(1, 50)
  @Field(() => String)
  code: string;

  /**
   * Qué clase de cobro es.
   *
   * Manda más de lo que parece: **solo `CASH` toca la gaveta** y solo del
   * efectivo sale vuelto. Marcar una transferencia como efectivo descuadra el
   * arqueo del turno.
   */
  @IsEnum(PaymentMethodType)
  @Field(() => PaymentMethodType)
  type: PaymentMethodType;

  /**
   * Si hace falta el número de la operación para cobrar con ella.
   *
   * Encendido, el punto de venta no deja cerrar la venta sin él. Es lo que
   * permite encontrar después el depósito en el estado del banco.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  requiresReference?: boolean;
}

@InputType()
export class UpdatePaymentMethodInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsOptional()
  @IsString()
  @Length(2, 100)
  @Field(() => String, { nullable: true })
  name?: string;

  @IsOptional()
  @IsString()
  @Length(1, 50)
  @Field(() => String, { nullable: true })
  code?: string;

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  requiresReference?: boolean;
}

@InputType()
export class SetPaymentMethodActiveInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsBoolean()
  @Field(() => Boolean)
  active: boolean;
}
