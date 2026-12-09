import { Field, Float, InputType } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from 'class-validator';

import { TaxClassification } from '../../utils/enums';

/**
 * Mantener los catálogos que ya existen: impuestos y listas de precios.
 *
 * Aparte de `catalog-setup.input.ts` porque son dos momentos distintos. Aquel
 * es el alta a mitad de crear un producto —lo mínimo para que el producto
 * exista—; esto es la pantalla de configuración, donde se corrige lo que quedó
 * mal escrito y se retira lo que ya no se usa.
 *
 * **Nada se borra.** Ocho tablas apuntan a `taxes` y otras ocho a
 * `price_lists`: una venta de hace tres meses sabe con qué impuesto se cobró y
 * con qué lista se le puso precio. Lo que hay es desactivar, que los saca de
 * donde se elige sin tocar lo ya registrado.
 */

@InputType()
export class UpdateTaxInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsOptional()
  @IsString()
  @Length(1, 150)
  @Field(() => String, { nullable: true })
  name?: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  code?: string;

  /**
   * Tasa en fracción: el 15 % es `0.15`, no `15`.
   *
   * Cambiarla **no reescribe nada**: cada línea vendida guarda en
   * `sale_item_taxes` el nombre y la tasa con que se cobró, así que una venta
   * de ayer sigue diciendo lo que dijo. Lo que cambia es de aquí en adelante.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(1)
  @Field(() => Float, { nullable: true })
  rate?: number;

  /** Si el precio del estante ya lo lleva dentro. Ver docs/taxes.md. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isInclusive?: boolean;

  /**
   * Tipo del impuesto: `GRAVADO` (tasa > 0), `EXENTO`, `EXONERADO` o
   * `EXPORTACION` (tasa 0). Omitido = sin cambio.
   */
  @IsOptional()
  @IsEnum(TaxClassification)
  @Field(() => TaxClassification, { nullable: true })
  classification?: TaxClassification;
}

@InputType()
export class SetTaxActiveInput {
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

@InputType()
export class CreatePriceListInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsString()
  @Length(2, 150)
  @Field(() => String)
  name: string;

  @IsString()
  @Length(1, 100)
  @Field(() => String)
  code: string;

  /**
   * Si se omite, la de la tienda.
   *
   * Una lista en otra moneda es un caso real —precios en dólares para un
   * mayorista— pero es la excepción, y heredar evita que cada lista nueva
   * arranque pidiendo una decisión que casi siempre es la misma.
   */
  @IsOptional()
  @IsString()
  @Length(3, 3)
  @Field(() => String, { nullable: true })
  currencyCode?: string;
}

@InputType()
export class UpdatePriceListInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsOptional()
  @IsString()
  @Length(2, 150)
  @Field(() => String, { nullable: true })
  name?: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  code?: string;

  /**
   * Marcarla como la de siempre.
   *
   * Solo se puede poner, no quitar: una tienda sin lista por defecto no sabe
   * con qué precio vender. Para cambiarla, se marca la otra y esta deja de
   * serlo sola.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isDefault?: boolean;
}

@InputType()
export class SetPriceListActiveInput {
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
