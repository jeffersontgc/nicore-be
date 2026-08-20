import { Field, Float, InputType } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
  ValidateNested,
} from 'class-validator';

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
   * El impuesto tal como viene en el papel.
   *
   * Se manda, no se calcula: quien emite el recibo redondea a su manera, y un
   * gasto que no cuadra al centavo con su comprobante es una discusión cada mes
   * con quien lleva la contabilidad.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  taxAmount?: number;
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
  @Min(0.01)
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
