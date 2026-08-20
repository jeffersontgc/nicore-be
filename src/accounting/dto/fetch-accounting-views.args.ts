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

import { JournalEntryStatus } from '../../utils/enums';

/** Cómo se ordena el libro diario. */
export enum JournalOrder {
  /** Lo más reciente primero. Es como se revisa. */
  RECENT = 'RECENT',
  /** Por fecha ascendente: es como se lee un libro diario impreso. */
  CHRONOLOGICAL = 'CHRONOLOGICAL',
  /** Los de más importe primero, para encontrar lo grande. */
  AMOUNT = 'AMOUNT',
}

registerEnumType(JournalOrder, { name: 'JournalOrder' });

/**
 * Los filtros del libro diario.
 *
 * Son once porque las preguntas que se le hacen a un libro diario son de once
 * formas distintas, y cada una es un cruce: "los asientos de caja de la semana",
 * "todo lo que toca la cuenta de fiado", "lo que no está contabilizado
 * todavía", "los de más de diez mil", "los que puso Marta".
 */
@ArgsType()
export class FetchJournalArgs {
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 25 })
  take: number;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  /** Busca en el número de asiento, la descripción y la referencia. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  /** Varios estados a la vez: borrador y contabilizado se revisan juntos. */
  @IsOptional()
  @IsArray()
  @IsEnum(JournalEntryStatus, { each: true })
  @Field(() => [JournalEntryStatus], { nullable: true })
  statuses?: JournalEntryStatus[];

  /** El diario: ventas, compras, gastos, caja, inventario, manual. */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Field(() => [String], { nullable: true })
  journalCodes?: string[];

  /** Solo los asientos que tocan esta cuenta. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  accountUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  periodUuid?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;

  /** De qué tipo de documento salió: `SALE`, `EXPENSE`, `PURCHASE`… */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Field(() => [String], { nullable: true })
  sourceTypes?: string[];

  /** Solo los asientos escritos a mano, sin documento detrás. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  manualOnly?: boolean;

  @IsOptional()
  @IsNumber()
  @Field(() => Float, { nullable: true })
  minimumAmount?: number;

  @IsOptional()
  @IsNumber()
  @Field(() => Float, { nullable: true })
  maximumAmount?: number;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  createdByUuid?: string;

  @IsOptional()
  @IsEnum(JournalOrder)
  @Field(() => JournalOrder, { nullable: true })
  order?: JournalOrder;
}

/**
 * El libro mayor de una cuenta.
 *
 * Pide cuenta y rango obligatorios: un mayor de todas las cuentas y de toda la
 * historia no es un informe, es un volcado de la tabla.
 */
@ArgsType()
export class FetchLedgerArgs {
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  @IsUUID()
  @Field(() => String)
  accountUuid: string;

  @IsDateString()
  @Field(() => String)
  from: string;

  @IsDateString()
  @Field(() => String)
  to: string;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 100 })
  take: number;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  /** Con los borradores incluidos, para ver qué pasaría al contabilizarlos. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  includeDrafts?: boolean;
}

/** Los estados financieros y el balance de comprobación. */
@ArgsType()
export class FetchStatementArgs {
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  @IsDateString()
  @Field(() => String)
  from: string;

  @IsDateString()
  @Field(() => String)
  to: string;

  /**
   * Enseña también las cuentas sin movimiento.
   *
   * Apagado por omisión: un balance con veinte cuentas en cero esconde las seis
   * que importan. Se enciende cuando hay que entregar el plan completo.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  includeEmpty?: boolean;

  /** Con los borradores, para ver el resultado antes de contabilizarlos. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  includeDrafts?: boolean;

  /**
   * Compara contra el mismo largo de rango justo anterior.
   *
   * Encendido por omisión en el estado de resultados: una utilidad suelta no
   * dice nada, solo significa algo al lado de la del mes pasado.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  compare?: boolean;
}

/** Los movimientos bancarios de una cuenta. */
@ArgsType()
export class FetchBankTransactionsArgs {
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  financialAccountUuid?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Field(() => [String], { nullable: true })
  types?: string[];

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;

  /** Solo lo que falta marcar. Es la vista de trabajo de una conciliación. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  pendingOnly?: boolean;

  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  @IsOptional()
  @IsNumber()
  @Field(() => Float, { nullable: true })
  minimumAmount?: number;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 30 })
  take: number;
}

/** Lo que falta contabilizar, por origen. */
@ArgsType()
export class FetchPendingArgs {
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;
}
