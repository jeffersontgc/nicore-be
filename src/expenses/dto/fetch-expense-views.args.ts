import { ArgsType, Field, Float, Int, registerEnumType } from '@nestjs/graphql';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

/**
 * Sobre qué fecha filtra el rango.
 *
 * `EXPENSE` es cuándo se gastó, `DUE` cuándo hay que pagarlo y `CREATED` cuándo
 * se apuntó. Las tres se separan porque el recibo del alquiler de agosto puede
 * apuntarse en septiembre y vencer en octubre, y cada pregunta quiere una.
 */
export enum ExpenseDateField {
  EXPENSE = 'EXPENSE',
  DUE = 'DUE',
  CREATED = 'CREATED',
}

registerEnumType(ExpenseDateField, { name: 'ExpenseDateField' });

/** Cómo se ordena la lista. */
export enum ExpenseOrder {
  /** Lo más reciente primero. Es cómo se revisa lo que acaba de pasar. */
  RECENT = 'RECENT',
  /** Por vencimiento: el orden con el que se decide a quién pagarle. */
  DUE = 'DUE',
  /** De mayor a menor. Es cómo se busca dónde se está yendo la plata. */
  AMOUNT = 'AMOUNT',
  /** Por categoría, para revisar un rubro completo. */
  CATEGORY = 'CATEGORY',
}

registerEnumType(ExpenseOrder, { name: 'ExpenseOrder' });

/** Cómo se agrupa el resumen. */
export enum ExpenseGrouping {
  CATEGORY = 'CATEGORY',
  MONTH = 'MONTH',
  BRANCH = 'BRANCH',
  SUPPLIER = 'SUPPLIER',
  PAYMENT_METHOD = 'PAYMENT_METHOD',
}

registerEnumType(ExpenseGrouping, { name: 'ExpenseGrouping' });

/**
 * Los filtros de la lista de gastos.
 *
 * Son muchos porque la misma tabla contesta "qué falta pagar", "cuánto llevo en
 * luz este año", "qué apuntó Marta la semana pasada", "qué gastos pasan de mil"
 * y "qué está sin aprobar". Cada una es un cruce distinto de los mismos ejes:
 * estado, categoría, quién cobra, dónde, cuándo y cuánto.
 */
@ArgsType()
export class FetchExpensesViewArgs {
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 20 })
  take: number;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  /** Número, referencia del recibo, descripción, proveedor o empleado. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  // ─── Los ejes ─────────────────────────────────────────────────────────────

  /** Varios estados a la vez: "sin aprobar" son dos, no uno. */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Field(() => [String], { nullable: true })
  statuses?: string[];

  /** Varias categorías: los rubros se revisan en grupo. */
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  @Field(() => [String], { nullable: true })
  categoryUuids?: string[];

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

  /** Con qué se pagó. Para cuadrar contra la caja o contra el banco. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  paymentMethodUuid?: string;

  /** Quién lo apuntó. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  createdByUuid?: string;

  // ─── Rango de fechas ──────────────────────────────────────────────────────

  @IsOptional()
  @IsEnum(ExpenseDateField)
  @Field(() => ExpenseDateField, { nullable: true })
  dateField?: ExpenseDateField;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;

  // ─── Rango de importe ─────────────────────────────────────────────────────

  /**
   * Desde cuánto.
   *
   * Es el filtro con el que se busca a dónde se va la plata: veinte gastos de
   * cien no son el problema, uno de cinco mil sí.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  minimumAmount?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  maximumAmount?: number;

  // ─── Atajos ───────────────────────────────────────────────────────────────

  /** Lo que falta pagar. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  unpaidOnly?: boolean;

  /** Se pasó de la fecha de pago y sigue debiendo. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  overdueOnly?: boolean;

  /** En borrador: alguien lo apuntó y nadie lo ha aprobado. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  pendingApprovalOnly?: boolean;

  /** Sin fecha de pago. No aparecen en lo vencido, y por eso se olvidan. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  undatedOnly?: boolean;

  /** Los que se le deben a un empleado: plata que puso de su bolsillo. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  reimbursementsOnly?: boolean;

  /** Sin comprobante. Es lo que un contador pide primero. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  withoutReceiptOnly?: boolean;

  @IsOptional()
  @IsEnum(ExpenseOrder)
  @Field(() => ExpenseOrder, { nullable: true })
  order?: ExpenseOrder;
}

/** El resumen del gasto. Comparte filtros con la lista para que cuadren. */
@ArgsType()
export class FetchExpenseSummaryArgs {
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;

  /**
   * Cómo se reparte.
   *
   * Por omisión, por categoría: es la pregunta con la que se abre el resumen
   * —"¿en qué se me va la plata?"— y las otras cuatro son maneras de partir la
   * misma respuesta.
   */
  @IsOptional()
  @IsEnum(ExpenseGrouping)
  @Field(() => ExpenseGrouping, { nullable: true })
  groupBy?: ExpenseGrouping;
}
