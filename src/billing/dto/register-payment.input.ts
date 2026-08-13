import { InputType, Field, Float } from '@nestjs/graphql';
import {
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

import { PlatformPaymentMethod } from '../../utils/enums';

@InputType()
export class RegisterPaymentInput {
  @IsNotEmpty()
  @IsUUID()
  @Field(() => String)
  chargeUuid: string;

  /**
   * Monto cobrado. Puede ser menor al saldo: el abono parcial es la norma en
   * cobro presencial, no la excepción.
   */
  @IsPositive()
  @Field(() => Float)
  amount: number;

  @IsEnum(PlatformPaymentMethod)
  @Field(() => PlatformPaymentMethod, {
    defaultValue: PlatformPaymentMethod.CASH,
  })
  method: PlatformPaymentMethod = PlatformPaymentMethod.CASH;

  /**
   * Cuándo se cobró de verdad. Se omite cuando se registra en el momento;
   * se envía en la captura posterior, cuando el cobrador no tuvo señal.
   */
  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  paidAt?: string;

  /** Número del recibo físico que se le dejó al cliente. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Field(() => String, { nullable: true })
  receiptNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Field(() => String, { nullable: true })
  notes?: string;
}
