import { Field, Float, InputType } from '@nestjs/graphql';
import {
  IsBoolean,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

/**
 * Los ajustes de operación de la tienda.
 *
 * **No lleva zona horaria, moneda ni "cobra impuesto"** aunque estén en la misma
 * tabla, y es a propósito: los tres reinterpretan lo ya registrado. Cambiar la
 * zona reagrupa por día informes que ya se cerraron; apagar el impuesto cambia
 * cómo se leen totales ya cobrados. Se ajustan desde el console, donde hay
 * alguien que puede avisar antes de tocarlos.
 */
@InputType()
export class UpdateStoreSettingsInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** Dejar vender sin existencia. Apagado, el punto de venta frena. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  allowNegativeStock?: boolean;

  /** Si se puede fiar. Apagarlo no borra la cartera: deja de crecer. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  allowCreditSales?: boolean;

  /**
   * El límite que se le pone a un cliente nuevo.
   *
   * Con tope: un límite de siete cifras por un cero de más es una cartera
   * incobrable, y el error no se ve hasta que hay que cobrar.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10_000_000)
  @Field(() => Float, { nullable: true })
  defaultCreditLimit?: number;

  /** Un turno de caja por persona, o uno compartido por la caja. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  cashSessionPerUser?: boolean;

  /** Si se calculan comisiones. Ver commissions.md. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  commissionEnabled?: boolean;
}
