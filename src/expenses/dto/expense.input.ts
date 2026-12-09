import { Field, Float, InputType } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

import { IrWithholdingInput } from '../../ir-withholdings/dto/ir-withholding.input';
import { MAX_VAT_ROUNDING_ADJUSTMENT } from '../../stores/fiscal/purchase-vat.rules';

/**
 * Una línea del gasto.
 *
 * La categoría va en la línea y no en el gasto porque un mismo recibo mezcla
 * cosas: el pago al ferretero trae material y flete, y meterlo todo en una
 * categoría hace que el reporte del mes diga que la tienda gasta en "varios".
 */
@InputType()
export class ExpenseLineInput {
  @IsUUID()
  @Field(() => String)
  categoryUuid: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  description?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Field(() => Float, { nullable: true })
  quantity?: number;

  /** Lo que cuesta cada uno, sin impuesto. */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float)
  unitAmount: number;

  /**
   * Impuestos del catálogo que lleva la línea (IVA sobre el monto sin IVA).
   *
   * Omitido o `[]` = sin impuesto: no hay variante de la que heredar. Máximo
   * 5, sin repetir. El monto lo calcula el servidor; para cuadrar con el papel
   * del emisor está el ajuste de redondeo del gasto (`taxAdjustment`).
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  @Field(() => [String], { nullable: true })
  taxUuids?: string[];
}

/**
 * Alta de un gasto.
 *
 * Nace en borrador. Es a propósito: el gasto se apunta cuando llega el papel,
 * muchas veces por quien lo recibe en el mostrador, y aprobarlo es una decisión
 * aparte que toma el dueño.
 */
@InputType()
export class CreateExpenseInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** Sucursal a la que se le carga. Sin ella el gasto es de la tienda entera. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  /** A quién se le paga, cuando es un proveedor registrado. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  supplierUuid?: string;

  /**
   * El empleado que lo pagó de su bolsillo, o al que se le adelanta.
   *
   * Es el caso del reembolso: alguien puso la plata y hay que devolvérsela. Sin
   * esta columna, ese gasto queda sin dueño y nadie sabe a quién pagarle.
   */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  employeeUuid?: string;

  /** Cuándo se gastó. No es cuándo se apuntó: el recibo puede ser de ayer. */
  @IsDateString()
  @Field(() => String)
  expenseDate: string;

  /** Cuándo hay que pagarlo. De aquí sale la lista de lo vencido. */
  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  dueDate?: string;

  /** El número del recibo o la factura que respalda el gasto. */
  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  vendorReference?: string;

  /**
   * Fecha de emisión del papel (YYYY-MM-DD). No puede ser posterior a
   * `expenseDate`. Omitida = la fecha del gasto.
   */
  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  vendorDocumentDate?: string;

  /**
   * RUC del emisor, tecleado (luz, agua o teléfono sin proveedor registrado).
   * Se normaliza y valida. Si no se teclea, se copia de la ficha del proveedor.
   */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  vendorTaxId?: string;

  /** Nombre o razón social del emisor. Si no se teclea, se copia de la ficha del proveedor. */
  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  vendorName?: string;

  /**
   * Ajuste de redondeo del IVA para cuadrar con el papel, entre -1,00 y 1,00.
   * Se suma al impuesto gravado de mayor monto.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-MAX_VAT_ROUNDING_ADJUSTMENT)
  @Max(MAX_VAT_ROUNDING_ADJUSTMENT)
  @Field(() => Float, { nullable: true })
  taxAdjustment?: number;

  @IsOptional()
  @IsString()
  @Length(1, 2000)
  @Field(() => String, { nullable: true })
  description?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExpenseLineInput)
  @Field(() => [ExpenseLineInput])
  lines: ExpenseLineInput[];

  /**
   * Pago en el mismo acto.
   *
   * Es lo más común en una pulpería: se paga la luz y se apunta, no se apunta y
   * se paga tres días después. En efectivo sale de la caja abierta.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Field(() => Float, { nullable: true })
  paidNow?: number;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  paymentMethodUuid?: string;

  /**
   * Retención IR en la fuente. Nulo = no retener. Se calcula en el servidor
   * sobre la base sin IVA; ver `IrWithholdingInput`.
   */
  @IsOptional()
  @ValidateNested()
  @Type(() => IrWithholdingInput)
  @Field(() => IrWithholdingInput, { nullable: true })
  irWithholding?: IrWithholdingInput;
}

/** Cambios sobre un gasto que todavía no se aprobó. */
@InputType()
export class UpdateExpenseInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  supplierUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  employeeUuid?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  expenseDate?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  dueDate?: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  @Field(() => String, { nullable: true })
  vendorReference?: string;

  /**
   * Fecha de emisión del papel (YYYY-MM-DD). No puede ser posterior a
   * `expenseDate`. Omitida = sin cambio; vacía = vuelve a la fecha del gasto.
   */
  @IsOptional()
  @IsString()
  @Length(0, 30)
  @Field(() => String, { nullable: true })
  vendorDocumentDate?: string;

  /**
   * RUC del emisor, tecleado (luz, agua o teléfono sin proveedor registrado).
   * Se normaliza y valida. Omitido = sin cambio; vacío = lo borra.
   */
  @IsOptional()
  @IsString()
  @Length(0, 100)
  @Field(() => String, { nullable: true })
  vendorTaxId?: string;

  /** Nombre o razón social del emisor. Omitido = sin cambio; vacío = lo borra. */
  @IsOptional()
  @IsString()
  @Length(0, 255)
  @Field(() => String, { nullable: true })
  vendorName?: string;

  /**
   * Ajuste de redondeo del IVA para cuadrar con el papel, entre -1,00 y 1,00.
   * Se suma al impuesto gravado de mayor monto. Solo junto con `lines`.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-MAX_VAT_ROUNDING_ADJUSTMENT)
  @Max(MAX_VAT_ROUNDING_ADJUSTMENT)
  @Field(() => Float, { nullable: true })
  taxAdjustment?: number;

  @IsOptional()
  @IsString()
  @Length(0, 2000)
  @Field(() => String, { nullable: true })
  description?: string;

  /**
   * Las líneas se reemplazan enteras cuando vienen.
   *
   * Un gasto en borrador se corrige mirando el papel otra vez, así que casi
   * siempre se rehace la lista completa; parchear línea por línea sería una API
   * más grande para el caso que menos ocurre.
   */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExpenseLineInput)
  @Field(() => [ExpenseLineInput], { nullable: true })
  lines?: ExpenseLineInput[];
}

/**
 * Pagar un gasto, entero o en parte.
 *
 * **En efectivo sale de la caja abierta.** Es el movimiento que más fácil se
 * pierde: plata que sale de la gaveta sin quedar registrada hace que el arqueo
 * de la noche salga corto y nadie sepa por qué.
 */
@InputType()
export class PayExpenseInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  // 0 solo vale junto a `irWithholding` (registrar la retención sin pagar);
  // el servicio rechaza amount < 0.01 cuando no viene retención.
  @Min(0)
  @Field(() => Float)
  amount: number;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  paymentMethodUuid?: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  reference?: string;

  /**
   * Retención IR en la fuente. Nulo = no retener. Se calcula en el servidor
   * sobre la base sin IVA; ver `IrWithholdingInput`.
   */
  @IsOptional()
  @ValidateNested()
  @Type(() => IrWithholdingInput)
  @Field(() => IrWithholdingInput, { nullable: true })
  irWithholding?: IrWithholdingInput;
}

/** Una categoría de gasto. */
@InputType()
export class ExpenseCategoryInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** Con uuid se edita; sin él se crea. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  uuid?: string;

  @IsString()
  @Length(1, 150)
  @Field(() => String)
  name: string;

  /** Código corto, único por tienda. Se genera del nombre si no viene. */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  code?: string;

  @IsOptional()
  @IsString()
  @Length(0, 2000)
  @Field(() => String, { nullable: true })
  description?: string;

  /**
   * Apagada deja de ofrecerse al apuntar un gasto nuevo.
   *
   * No se borra: los gastos viejos siguen apuntando a ella y el reporte del año
   * pasado tiene que seguir sabiendo cómo se llamaba.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isActive?: boolean;
}
