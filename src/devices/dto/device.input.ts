import { Field, InputType, Int } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from 'class-validator';

import {
  DeviceConnection,
  DeviceKind,
  DeviceProtocol,
  DeviceReportStatus,
  DeviceSupportStatus,
} from '../../utils/enums';

/** Dar de alta o corregir un aparato de la tienda. */
@InputType()
export class SaveStoreDeviceInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** Sin uuid es un alta; con uuid, una corrección. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  uuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  /**
   * El modelo del catálogo, si se reconoció.
   *
   * Opcional a propósito: un aparato desconocido se registra igual. Negarse a
   * guardarlo dejaría al dueño sin poder trabajar hasta que alguien añada su
   * marca al catálogo.
   */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  deviceModelUuid?: string;

  @IsEnum(DeviceKind)
  @Field(() => DeviceKind)
  kind: DeviceKind;

  @IsEnum(DeviceConnection)
  @Field(() => DeviceConnection)
  connection: DeviceConnection;

  @IsString()
  @Length(2, 120, {
    message: 'Ponele un nombre de al menos dos letras.',
  })
  @Field(() => String)
  name: string;

  @IsOptional()
  @IsString()
  @Length(1, 190)
  @Field(() => String, { nullable: true })
  identifier?: string;

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isDefault?: boolean;

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isActive?: boolean;

  /** Ancho del papel, para las impresoras de tickets. */
  @IsOptional()
  @IsInt()
  @Min(40)
  @Max(120)
  @Field(() => Int, { nullable: true })
  paperWidthMm?: number;
}

/**
 * Reportar un aparato que no funcionó.
 *
 * El síntoma pide **veinte caracteres**: «no imprime» no le sirve a quien va a
 * trabajar el soporte, y pedir un poco más obliga a decir qué pasó de verdad.
 */
@InputType()
export class ReportDeviceInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** El aparato de la tienda, si estaba registrado. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeDeviceUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  deviceModelUuid?: string;

  @IsEnum(DeviceKind)
  @Field(() => DeviceKind)
  kind: DeviceKind;

  @IsEnum(DeviceConnection)
  @Field(() => DeviceConnection)
  connection: DeviceConnection;

  @IsOptional()
  @IsString()
  @Length(1, 80)
  @Field(() => String, { nullable: true })
  make?: string;

  @IsOptional()
  @IsString()
  @Length(1, 120)
  @Field(() => String, { nullable: true })
  model?: string;

  @IsOptional()
  @IsString()
  @Length(1, 190)
  @Field(() => String, { nullable: true })
  identifier?: string;

  @IsString()
  @Length(20, 2000, {
    message:
      'Contá qué pasó con un poco de detalle: «no imprime» no alcanza para arreglarlo.',
  })
  @Field(() => String)
  symptom: string;
}

/** Del lado del súper administrador: mover un reporte. */
@InputType()
export class ResolveDeviceReportInput {
  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsEnum(DeviceReportStatus)
  @Field(() => DeviceReportStatus)
  status: DeviceReportStatus;

  @IsOptional()
  @IsString()
  @Length(4, 2000)
  @Field(() => String, { nullable: true })
  notes?: string;
}

/** Del lado del súper administrador: alta o corrección en el catálogo. */
@InputType()
export class SaveDeviceModelInput {
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  uuid?: string;

  @IsEnum(DeviceKind)
  @Field(() => DeviceKind)
  kind: DeviceKind;

  @IsEnum(DeviceConnection)
  @Field(() => DeviceConnection)
  connection: DeviceConnection;

  @IsEnum(DeviceProtocol)
  @Field(() => DeviceProtocol)
  protocol: DeviceProtocol;

  @IsString()
  @Length(2, 80)
  @Field(() => String)
  make: string;

  @IsString()
  @Length(1, 120)
  @Field(() => String)
  model: string;

  @IsEnum(DeviceSupportStatus)
  @Field(() => DeviceSupportStatus)
  supportStatus: DeviceSupportStatus;

  @IsOptional()
  @IsInt()
  @Min(40)
  @Max(120)
  @Field(() => Int, { nullable: true })
  paperWidthMm?: number;

  @IsOptional()
  @IsString({ each: true })
  @Field(() => [String], { nullable: true })
  matchPatterns?: string[];

  @IsOptional()
  @IsString()
  @Length(1, 2000)
  @Field(() => String, { nullable: true })
  notes?: string;
}
