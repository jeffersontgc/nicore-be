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
 * Las tres listas que un producto necesita para existir bien: categoría, unidad
 * y —cuando la tienda traslada impuesto— el impuesto.
 *
 * Van juntas en un archivo porque se crean juntas: al dar de alta el primer
 * producto de una tienda no hay ninguna de las tres, y la pantalla las ofrece
 * en el mismo sitio para no mandar al dueño a configuración a mitad del alta.
 */

@InputType()
export class CreateCategoryInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsString()
  @Length(2, 150)
  @Field(() => String)
  name: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  code?: string;

  @IsOptional()
  @IsString()
  @Length(1, 1000)
  @Field(() => String, { nullable: true })
  description?: string;

  /** Categoría padre, para las jerarquías. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  parentUuid?: string;
}

@InputType()
export class UpdateCategoryInput {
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
   * Desactivar, no borrar.
   *
   * Los productos que la usan seguirían apuntando a ella, y una categoría
   * borrada deja el catálogo con un hueco que nadie sabe rellenar.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isActive?: boolean;
}

@InputType()
export class CreateUnitInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** Cómo se dice: "Unidad", "Libra", "Metro". */
  @IsString()
  @Length(1, 100)
  @Field(() => String)
  name: string;

  /** Código corto, único por tienda: `UND`, `LB`, `MT`. */
  @IsString()
  @Length(1, 50)
  @Field(() => String)
  code: string;

  /** Lo que se imprime junto a la cantidad: `u`, `lb`, `m`. */
  @IsOptional()
  @IsString()
  @Length(1, 20)
  @Field(() => String, { nullable: true })
  abbreviation?: string;

  /**
   * Si admite decimales.
   *
   * Importa de verdad: con `false`, vender 1,5 de algo no tiene sentido —media
   * gaseosa no se vende— y con `true` sí —libra y media de arroz—. Es la
   * diferencia entre un carrito que acepta cualquier número y uno que no deja
   * escribir un disparate.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  decimalAllowed?: boolean;
}

@InputType()
export class CreateTaxInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsString()
  @Length(1, 150)
  @Field(() => String)
  name: string;

  @IsString()
  @Length(1, 100)
  @Field(() => String)
  code: string;

  /** Tasa en fracción: el 15 % es `0.15`, no `15`. */
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(1)
  @Field(() => Float)
  rate: number;

  /**
   * Si el precio del estante ya lo lleva dentro.
   *
   * Con `true` el impuesto se extrae hacia atrás del precio; con `false` se
   * suma al final. Es la diferencia entre que el cliente pague los C$100 que
   * leyó o que le cobren C$115 y discuta, con razón. Ver docs/taxes.md.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isInclusive?: boolean;

  /**
   * Tipo del impuesto: `GRAVADO` (tasa > 0), `EXENTO`, `EXONERADO` o
   * `EXPORTACION` (tasa 0). Omitido = `GRAVADO`.
   */
  @IsOptional()
  @IsEnum(TaxClassification)
  @Field(() => TaxClassification, { nullable: true })
  classification?: TaxClassification;
}

@InputType()
export class CreateBrandInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsString()
  @Length(1, 150)
  @Field(() => String)
  name: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  code?: string;
}
