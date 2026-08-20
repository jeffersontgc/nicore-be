import { Field, Float, InputType } from '@nestjs/graphql';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import { ProductStatus, ProductType } from '../../utils/enums';

/** Un código de barras que resuelve a la variante. */
@InputType()
export class BarcodeInput {
  /**
   * El código tal como lo escribe el lector.
   *
   * Se restringe a lo imprimible sin espacios porque es lo que el lector emite:
   * un código con un espacio al final —que se cuela al pegarlo desde una hoja
   * de cálculo— no vuelve a coincidir nunca con el escaneo real.
   */
  @IsString()
  @Length(1, 100)
  @Matches(/^\S+$/, { message: 'El código no puede llevar espacios.' })
  @Field(() => String)
  barcode: string;

  /** Nota de por qué existe: "empaque anterior", "proveedor X". */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  label?: string;
}

/** Una variante nueva, tal como llega desde el alta del producto. */
@InputType()
export class ProductVariantInput {
  /**
   * SKU, único por tienda.
   *
   * Si no viene, el servidor lo genera del nombre. Un producto sin SKU no se
   * puede buscar de memoria en el punto de venta, y obligar a inventarlo en el
   * alta es lo que hace que la mitad del catálogo termine con "SKU1", "SKU2".
   */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Matches(/^[A-Za-z0-9._-]+$/, {
    message: 'El SKU solo admite letras, números, punto, guion y guion bajo.',
  })
  @Field(() => String, { nullable: true })
  sku?: string;

  /** Nombre de la variante: "500 ml", "Rojo / M". Vacío si el producto es uno solo. */
  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  name?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float)
  basePrice: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  costPrice?: number;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  unitUuid?: string;

  /** Impuestos que gravan esta variante. Solo se aplican si la tienda los traslada. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsUUID('4', { each: true })
  @Field(() => [String], { nullable: true })
  taxUuids?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => BarcodeInput)
  @Field(() => [BarcodeInput], { nullable: true })
  barcodes?: BarcodeInput[];

  /**
   * Existencia con la que la variante entra al sistema, en la sucursal dada.
   *
   * Opcional y separada del precio porque son dos decisiones distintas: se
   * puede dar de alta el producto hoy y contar el estante mañana. Deja su
   * movimiento de inventario; no escribe el saldo a mano.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(1_000_000)
  @Field(() => Float, { nullable: true })
  openingStock?: number;
}

/** Alta de un producto con al menos una variante. */
@InputType()
export class CreateProductInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /**
   * Sucursal donde entra la existencia inicial.
   *
   * Solo hace falta si alguna variante trae `openingStock`: el producto es de
   * la tienda, pero la mercadería está en un estante concreto.
   */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  @IsString()
  @Length(2, 255)
  @Field(() => String)
  name: string;

  @IsOptional()
  @IsString()
  @Length(1, 2000)
  @Field(() => String, { nullable: true })
  description?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  categoryUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  brandUuid?: string;

  @IsOptional()
  @IsEnum(ProductType)
  @Field(() => ProductType, { nullable: true })
  productType?: ProductType;

  /**
   * Las variantes. Al menos una, siempre.
   *
   * Un producto sin variante no tiene precio ni SKU —viven en la variante, no
   * en el producto— así que no se puede ni vender ni buscar. El caso corriente
   * es una sola, sin nombre: el producto **es** su variante.
   */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ProductVariantInput)
  @Field(() => [ProductVariantInput])
  variants: ProductVariantInput[];
}

/**
 * Cambios sobre el producto, no sobre sus variantes.
 *
 * El precio, el costo y el SKU no están aquí a propósito: viven en la variante
 * y se cambian con `updateProductVariant`, que además deja su histórico.
 */
@InputType()
export class UpdateProductInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsOptional()
  @IsString()
  @Length(2, 255)
  @Field(() => String, { nullable: true })
  name?: string;

  @IsOptional()
  @IsString()
  @Length(0, 2000)
  @Field(() => String, { nullable: true })
  description?: string;

  /** Cadena vacía para quitarla: el producto se queda sin categoría. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  categoryUuid?: string;

  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  brandUuid?: string;

  @IsOptional()
  @IsEnum(ProductStatus)
  @Field(() => ProductStatus, { nullable: true })
  status?: ProductStatus;
}

/** Alta de una variante sobre un producto que ya existe. */
@InputType()
export class CreateProductVariantInput extends ProductVariantInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  productUuid: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;
}

/**
 * Cambios sobre una variante.
 *
 * Cambiar `basePrice` o `costPrice` deja fila en el histórico. Es lo que hace
 * que un reporte de utilidad de marzo siga diciendo lo que decía en marzo
 * aunque el precio haya subido dos veces desde entonces.
 */
@InputType()
export class UpdateProductVariantInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Matches(/^[A-Za-z0-9._-]+$/, {
    message: 'El SKU solo admite letras, números, punto, guion y guion bajo.',
  })
  @Field(() => String, { nullable: true })
  sku?: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  @Field(() => String, { nullable: true })
  name?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  basePrice?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  costPrice?: number;

  /** Por qué cambió el precio. Va al histórico. */
  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  priceReason?: string;

  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  unitUuid?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsUUID('4', { each: true })
  @Field(() => [String], { nullable: true })
  taxUuids?: string[];

  @IsOptional()
  @IsEnum(ProductStatus)
  @Field(() => ProductStatus, { nullable: true })
  status?: ProductStatus;

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isDefault?: boolean;
}

/** Un código nuevo sobre una variante existente. */
@InputType()
export class AddBarcodeInput extends BarcodeInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  variantUuid: string;

  /** Si es el principal. Solo puede haber uno por variante. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isPrimary?: boolean;
}
