import { ArgsType, Field, Int, registerEnumType } from '@nestjs/graphql';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

import {
  AttendanceStatus,
  EmployeeStatus,
  LeaveStatus,
} from '../../utils/enums';

/** Cómo se ordena el directorio. */
export enum EmployeeOrder {
  /** Por apellido. Es como se busca a una persona. */
  NAME = 'NAME',
  /** Los más nuevos primero. */
  RECENT = 'RECENT',
  /** Por antigüedad, de más a menos. */
  TENURE = 'TENURE',
  /** Por sueldo base, de mayor a menor. */
  SALARY = 'SALARY',
}

registerEnumType(EmployeeOrder, { name: 'EmployeeOrder' });

/**
 * Los filtros del directorio.
 *
 * Catorce, y cada uno responde a una pregunta que se hace de verdad: "quién está
 * hoy", "a quién le vence el contrato", "quién no tiene contrato", "quién tiene
 * papeles por vencer", "quién no comisiona".
 */
@ArgsType()
export class FetchEmployeeDirectoryArgs {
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

  /** Busca en nombre, apellido, código, documento, correo y teléfono. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  /** Varios estados a la vez: activo y de permiso se miran juntos. */
  @IsOptional()
  @IsArray()
  @IsEnum(EmployeeStatus, { each: true })
  @Field(() => [EmployeeStatus], { nullable: true })
  statuses?: EmployeeStatus[];

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  positionUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  departmentUuid?: string;

  /**
   * El rango para las cifras de asistencia.
   *
   * El directorio en sí no se filtra por fechas —una persona no aparece y
   * desaparece— pero las horas trabajadas y los retrasos sí necesitan un
   * período. Sin rango, el mes en curso.
   */
  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;

  /** Solo quien está fichado ahora mismo. Es la pizarra del día. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  clockedInOnly?: boolean;

  /** Solo quien está de permiso hoy. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  onLeaveTodayOnly?: boolean;

  /**
   * Solo quien no tiene contrato activo.
   *
   * Es el filtro con el que se descubre un problema legal: gente trabajando sin
   * papel firmado.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  withoutContractOnly?: boolean;

  /** Solo a quien le vence el contrato en los próximos treinta días. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  contractExpiringOnly?: boolean;

  /** Solo quien tiene documentos vencidos o por vencer. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  expiringDocumentsOnly?: boolean;

  /** Solo quien tiene cuenta para entrar al sistema. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  withAccessOnly?: boolean;

  /** Solo quien no tiene plan de comisiones vigente. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  withoutCommissionPlanOnly?: boolean;

  @IsOptional()
  @IsEnum(EmployeeOrder)
  @Field(() => EmployeeOrder, { nullable: true })
  order?: EmployeeOrder;
}

/** La pizarra de asistencia. */
@ArgsType()
export class FetchAttendanceArgs {
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 30 })
  take: number;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  employeeUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  @IsOptional()
  @IsArray()
  @IsEnum(AttendanceStatus, { each: true })
  @Field(() => [AttendanceStatus], { nullable: true })
  statuses?: AttendanceStatus[];

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;

  /** Solo los turnos que siguen abiertos: gente que no marcó la salida. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  openOnly?: boolean;

  /** Solo los turnos con horas extra. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  overtimeOnly?: boolean;
}

/** La pizarra de ausencias. */
@ArgsType()
export class FetchLeavesArgs {
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 30 })
  take: number;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  employeeUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  leaveTypeUuid?: string;

  @IsOptional()
  @IsArray()
  @IsEnum(LeaveStatus, { each: true })
  @Field(() => [LeaveStatus], { nullable: true })
  statuses?: LeaveStatus[];

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;

  /** Solo los que incluyen hoy: quién falta ahora mismo. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  activeTodayOnly?: boolean;

  /** Solo los no pagados, que son los que afectan la nómina al revés. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  unpaidOnly?: boolean;
}
