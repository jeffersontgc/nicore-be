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

import { CommissionStatus } from '../../utils/enums';

/** Cómo se ordena el listado de comisiones. */
export enum CommissionOrder {
  /** Lo último calculado primero. Es como se revisa. */
  RECENT = 'RECENT',
  /** Por importe, para encontrar lo grande. */
  AMOUNT = 'AMOUNT',
  /** Por persona, para leerlo de corrido. */
  EMPLOYEE = 'EMPLOYEE',
}

registerEnumType(CommissionOrder, { name: 'CommissionOrder' });

/**
 * Los filtros del listado de comisiones.
 *
 * Trece, porque las preguntas que se le hacen a una lista de comisiones son de
 * trece formas: "lo que le debo a Marta", "lo que falta aprobar", "los ajustes en
 * negativo de este mes", "lo que salió de la regla de ferretería", "las
 * comisiones de más de mil".
 */
@ArgsType()
export class FetchCommissionEntriesViewArgs {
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

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  employeeUuid?: string;

  /** Varios estados a la vez: pendiente y aprobado se revisan juntos. */
  @IsOptional()
  @IsArray()
  @IsEnum(CommissionStatus, { each: true })
  @Field(() => [CommissionStatus], { nullable: true })
  statuses?: CommissionStatus[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Field(() => [String], { nullable: true })
  ruleTypes?: string[];

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  planUuid?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;

  @IsOptional()
  @IsNumber()
  @Field(() => Float, { nullable: true })
  minimumAmount?: number;

  @IsOptional()
  @IsNumber()
  @Field(() => Float, { nullable: true })
  maximumAmount?: number;

  /**
   * Solo los ajustes en negativo.
   *
   * Es el filtro con el que se revisa una discusión: un vendedor que dice que le
   * bajaron la comisión quiere ver exactamente qué se le descontó y por qué.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  clawbacksOnly?: boolean;

  /** Solo los bonos por meta, que no vienen de una venta. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  bonusesOnly?: boolean;

  /** Solo lo que ya está en una liquidación. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  settledOnly?: boolean;

  /** Busca en el número de venta y en la nota del asiento. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  @IsOptional()
  @IsEnum(CommissionOrder)
  @Field(() => CommissionOrder, { nullable: true })
  order?: CommissionOrder;
}

/** El resumen por persona de un rango. */
@ArgsType()
export class FetchCommissionSummaryArgs {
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
   * Incluye a quien no comisionó nada en el rango.
   *
   * Apagado por omisión, pero **el resumen siempre enseña a quien vende sin
   * plan**: es un aviso, no una fila más. Alguien vendiendo sin plan asignado no
   * está cobrando comisión y nadie se enteraría hasta que reclame.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  includeInactive?: boolean;
}
