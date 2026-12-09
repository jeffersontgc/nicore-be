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

import { FiscalRegime, SupplierStatus, SupplierType } from '../../utils/enums';

/**
 * Alta de un proveedor.
 *
 * El nombre puede venir como negocio o como persona porque las dos cosas
 * existen: la distribuidora tiene razón social y el señor que trae los huevos
 * tiene nombre y apellido. El servicio exige uno de los dos.
 */
@InputType()
export class CreateSupplierInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsOptional()
  @IsEnum(SupplierType)
  @Field(() => SupplierType, { nullable: true })
  type?: SupplierType;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  businessName?: string;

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

  /** Código interno, único por tienda. Se genera del nombre si no viene. */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  supplierCode?: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  taxId?: string;

  /** Régimen del proveedor ante la DGI. Omitido = sin declarar. */
  @IsOptional()
  @IsEnum(FiscalRegime)
  @Field(() => FiscalRegime, { nullable: true })
  fiscalRegime?: FiscalRegime;

  /** Código de retención IR por defecto. Omitido = el automático (22). */
  @IsOptional()
  @IsString()
  @Length(1, 10)
  @Field(() => String, { nullable: true })
  irWithholdingCode?: string;

  /** Presenta constancia de no retención. Omitido = false. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isIrWithholdingExempt?: boolean;

  @IsOptional()
  @IsEmail()
  @Field(() => String, { nullable: true })
  email?: string;

  @IsOptional()
  @IsString()
  @Length(1, 30)
  @Field(() => String, { nullable: true })
  phone?: string;

  /**
   * Días de plazo que da el proveedor.
   *
   * De aquí sale el vencimiento de cada factura suya, así que es el campo que
   * más se mira de esta pantalla aunque no lo parezca.
   */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Field(() => Int, { nullable: true })
  paymentTermsDays?: number;

  /** Hasta cuánto nos fía. Es una referencia suya: avisa, no bloquea. */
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

/** Cambios sobre un proveedor. */
@InputType()
export class UpdateSupplierInput {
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
  businessName?: string;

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
  @Length(0, 100)
  @Field(() => String, { nullable: true })
  taxId?: string;

  /** Régimen del proveedor ante la DGI. Omitido = sin cambio (no se puede volver a nulo). */
  @IsOptional()
  @IsEnum(FiscalRegime)
  @Field(() => FiscalRegime, { nullable: true })
  fiscalRegime?: FiscalRegime;

  /**
   * Código de retención IR por defecto. Omitido = sin cambio; `null` explícito
   * (o vacío) = vuelve al automático (22).
   */
  @IsOptional()
  @IsString()
  @Length(0, 10)
  @Field(() => String, { nullable: true })
  irWithholdingCode?: string | null;

  /** Presenta constancia de no retención. Omitido = sin cambio. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isIrWithholdingExempt?: boolean;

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

  @IsOptional()
  @IsInt()
  @Min(0)
  @Field(() => Int, { nullable: true })
  paymentTermsDays?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  creditLimit?: number;

  /**
   * `BLOCKED` lo saca de los desplegables de compra sin borrarlo.
   *
   * Se bloquea, no se borra: sus facturas y su estado de cuenta siguen
   * existiendo, y un proveedor borrado dejaría esas filas apuntando al vacío.
   */
  @IsOptional()
  @IsEnum(SupplierStatus)
  @Field(() => SupplierStatus, { nullable: true })
  status?: SupplierStatus;

  @IsOptional()
  @IsString()
  @Length(0, 2000)
  @Field(() => String, { nullable: true })
  notes?: string;
}

/** Una persona de contacto del proveedor. */
@InputType()
export class SupplierContactInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  supplierUuid: string;

  @IsString()
  @Length(1, 255)
  @Field(() => String)
  firstname: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  lastname?: string;

  /** "Vendedor", "Cobrador", "Bodega". Es a quién se llama para qué. */
  @IsOptional()
  @IsString()
  @Length(1, 150)
  @Field(() => String, { nullable: true })
  position?: string;

  @IsOptional()
  @IsEmail()
  @Field(() => String, { nullable: true })
  email?: string;

  @IsOptional()
  @IsString()
  @Length(1, 30)
  @Field(() => String, { nullable: true })
  phone?: string;

  /** El principal es al que se llama primero. Solo puede haber uno. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isPrimary?: boolean;
}

/** Una dirección del proveedor. */
@InputType()
export class SupplierAddressInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  supplierUuid: string;

  /** "Bodega central", "Oficina". */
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

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isBilling?: boolean;

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isShipping?: boolean;
}

/**
 * Un producto que este proveedor surte.
 *
 * Es la tabla que contesta "¿a quién le compro esto?" cuando hay que reponer, y
 * la que permite comparar el mismo producto entre dos proveedores.
 */
@InputType()
export class SupplierProductInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  supplierUuid: string;

  @IsUUID()
  @Field(() => String)
  variantUuid: string;

  /** El código con el que **él** lo llama. Es el que va en su pedido. */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  supplierSku?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  currentCost?: number;

  /** Cuánto hay que pedirle como mínimo para que despache. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  minimumOrderQuantity?: number;

  /** Días que tarda en entregar. Es lo que decide con cuánta antelación pedir. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Field(() => Int, { nullable: true })
  leadTimeDays?: number;

  /** El preferido para este producto: el que se ofrece primero al reponer. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isPreferred?: boolean;
}
