import { Field, Float, InputType, Int } from '@nestjs/graphql';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsISO8601,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import {
  AttendanceStatus,
  CompensationType,
  ContractStatus,
  ContractType,
  EmployeeDocumentType,
  EmployeeStatus,
} from '../../utils/enums';

/** La ficha de una persona. */
@InputType()
export class EmployeeInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** Sin uuid, es un alta. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  uuid?: string;

  @IsNotEmpty()
  @IsString()
  @Length(2, 255)
  @Field(() => String)
  firstname: string;

  @IsNotEmpty()
  @IsString()
  @Length(2, 255)
  @Field(() => String)
  lastname: string;

  /**
   * El código con el que se le llama en la tienda.
   *
   * Único por tienda —hay un índice que lo garantiza— porque se usa para
   * buscarla a mano, y dos personas con el mismo código hacen esa búsqueda
   * inútil.
   */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  @Field(() => String, { nullable: true })
  employeeCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  @Field(() => String, { nullable: true })
  identityDocument?: string;

  @IsOptional()
  @IsEmail()
  @Field(() => String, { nullable: true })
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Field(() => String, { nullable: true })
  phone?: string;

  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  birthDate?: string;

  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  hireDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @Field(() => String, { nullable: true })
  address?: string;

  /**
   * A quién avisar si pasa algo.
   *
   * No es burocracia: es el dato que hace falta el día que alguien se corta en
   * la bodega, y el único momento en que se puede pedir con calma es al darle
   * de alta.
   */
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Field(() => String, { nullable: true })
  emergencyContactName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Field(() => String, { nullable: true })
  emergencyContactPhone?: string;

  /** Dónde trabaja. La primera es la principal. */
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  @Field(() => [String], { nullable: true })
  branchUuids?: string[];

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  positionUuid?: string;
}

/** Cambiar el estado de una persona, con su motivo. */
@InputType()
export class EmployeeStatusInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  employeeUuid: string;

  @IsEnum(EmployeeStatus)
  @Field(() => EmployeeStatus)
  status: EmployeeStatus;

  /**
   * Por qué.
   *
   * Obligatorio: el historial de estados sin motivo no sirve para nada, y es lo
   * primero que se consulta cuando hay una discusión laboral.
   */
  @IsNotEmpty()
  @IsString()
  @Length(4, 500)
  @Field(() => String)
  reason: string;

  /** Solo al terminar. Sin ella, se toma hoy. */
  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  effectiveDate?: string;
}

/** Un contrato. */
@InputType()
export class ContractInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  employeeUuid: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  uuid?: string;

  @IsEnum(ContractType)
  @Field(() => ContractType)
  contractType: ContractType;

  @IsISO8601()
  @Field(() => String)
  startDate: string;

  /** Sin fecha de fin es indefinido. Un `FIXED_TERM` la necesita. */
  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  endDate?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Field(() => Float, { nullable: true })
  salary?: number;

  @IsOptional()
  @IsString()
  @Length(3, 3)
  @Field(() => String, { nullable: true })
  currencyCode?: string;

  /** Horas por semana. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(168)
  @Field(() => Float, { nullable: true })
  workingHours?: number;

  @IsOptional()
  @IsEnum(ContractStatus)
  @Field(() => ContractStatus, { nullable: true })
  status?: ContractStatus;
}

/** Una línea de compensación: sueldo, viático, bono. */
@InputType()
export class CompensationInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  employeeUuid: string;

  @IsEnum(CompensationType)
  @Field(() => CompensationType)
  compensationType: CompensationType;

  @IsNumber()
  @Min(0)
  @Field(() => Float)
  amount: number;

  @IsOptional()
  @IsString()
  @Length(3, 3)
  @Field(() => String, { nullable: true })
  currencyCode?: string;

  @IsISO8601()
  @Field(() => String)
  effectiveFrom: string;
}

/** Un día del horario semanal. */
@InputType()
export class ScheduleDayInput {
  /** 0 domingo … 6 sábado, como en `Date.getDay()`. */
  @IsInt()
  @Min(0)
  @Max(6)
  @Field(() => Int)
  dayOfWeek: number;

  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  startTime?: string;

  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  endTime?: string;

  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  breakStartTime?: string;

  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  breakEndTime?: string;

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isDayOff?: boolean;
}

/** El horario semanal entero. */
@InputType()
export class ScheduleInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  employeeUuid: string;

  /**
   * Los siete días.
   *
   * Se reemplaza entero y no día a día: un horario es un conjunto que se lee de
   * corrido, y parchear un día deja al resto sin saber si sigue vigente.
   */
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ScheduleDayInput)
  @Field(() => [ScheduleDayInput])
  days: ScheduleDayInput[];
}

/** Marcar la entrada o la salida. */
@InputType()
export class AttendanceInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  employeeUuid: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Field(() => String, { nullable: true })
  notes?: string;
}

/** Corregir o registrar a mano un día de asistencia. */
@InputType()
export class AttendanceAdjustInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  uuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  employeeUuid?: string;

  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  checkIn?: string;

  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  checkOut?: string;

  @IsOptional()
  @IsEnum(AttendanceStatus)
  @Field(() => AttendanceStatus, { nullable: true })
  status?: AttendanceStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Field(() => String, { nullable: true })
  notes?: string;
}

/** Pedir un permiso o unas vacaciones. */
@InputType()
export class LeaveInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  employeeUuid: string;

  @IsUUID()
  @Field(() => String)
  leaveTypeUuid: string;

  @IsISO8601()
  @Field(() => String)
  startDate: string;

  @IsISO8601()
  @Field(() => String)
  endDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Field(() => String, { nullable: true })
  reason?: string;
}

/** Un tipo de ausencia: vacaciones, enfermedad, permiso sin sueldo. */
@InputType()
export class LeaveTypeInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  uuid?: string;

  @IsNotEmpty()
  @IsString()
  @Length(2, 150)
  @Field(() => String)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Field(() => String, { nullable: true })
  description?: string;

  /** Si se paga o no. Es lo que decide si entra en la nómina. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isPaid?: boolean;

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  requiresApproval?: boolean;

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isActive?: boolean;
}

/** Un documento de la carpeta de una persona. */
@InputType()
export class EmployeeDocumentInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  employeeUuid: string;

  @IsEnum(EmployeeDocumentType)
  @Field(() => EmployeeDocumentType)
  documentType: EmployeeDocumentType;

  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  @Field(() => String)
  name: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(2000)
  @Field(() => String)
  fileUrl: string;

  /**
   * Cuándo caduca.
   *
   * Es el dato que hace útil la carpeta: una licencia de conducir vencida en el
   * repartidor es un problema legal, y nadie la revisa si no hay algo que avise.
   */
  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  expiresAt?: string;
}

/** Un departamento o un puesto. */
@InputType()
export class OrgUnitInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  uuid?: string;

  @IsNotEmpty()
  @IsString()
  @Length(2, 255)
  @Field(() => String)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @Field(() => String, { nullable: true })
  description?: string;

  /** Solo para los puestos: a qué departamento pertenece. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  departmentUuid?: string;

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isActive?: boolean;
}
