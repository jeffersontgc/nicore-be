import { Field, Float, InputType } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

import { PosTemplate } from '../../utils/enums';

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

  /**
   * El impuesto que se le pone a un producto nuevo si no se le declara ninguno.
   *
   * Vale la pena tenerlo: una ferretería que traslada IVA no quiere elegirlo en
   * cada alta, y olvidarlo no se nota hasta que se cobra de menos. Mandar
   * `null` lo quita.
   */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  defaultTaxUuid?: string | null;

  /**
   * La disposición del punto de venta.
   *
   * Va validado contra el enum y no como texto libre: la columna es `varchar`
   * para no tener que migrar al añadir una plantilla, y sin esta comprobación
   * cualquier cadena quedaría guardada y el mostrador caería a la de siempre
   * sin que nadie supiera por qué.
   */
  @IsOptional()
  @IsEnum(PosTemplate)
  @Field(() => PosTemplate, { nullable: true })
  selectedTemplate?: PosTemplate;
}
