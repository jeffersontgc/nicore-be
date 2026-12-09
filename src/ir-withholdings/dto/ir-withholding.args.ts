import { ArgsType, Field, Float, Int } from '@nestjs/graphql';
import {
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from 'class-validator';

import { IrWithholdingSourceType } from '../../utils/enums';

/** Argumentos de `irWithholdingProposal`. */
@ArgsType()
export class IrWithholdingProposalArgs {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsEnum(IrWithholdingSourceType)
  @Field(() => IrWithholdingSourceType)
  sourceType: IrWithholdingSourceType;

  /** Documento existente (diálogos de pago): ignora proveedor y subtotal. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  documentUuid?: string;

  /** Documento nuevo: el proveedor al que se le retendría. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  supplierUuid?: string;

  /** Gasto nuevo sin proveedor: RUC o cédula tecleado. */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Field(() => String, { nullable: true })
  vendorTaxId?: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  vendorName?: string;

  /** Documento nuevo: base sin IVA. Requerido si no viene `documentUuid`. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  documentSubtotal?: number;

  @IsOptional()
  @IsString()
  @Length(1, 10)
  @Field(() => String, { nullable: true })
  code?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Field(() => Float, { nullable: true })
  baseAmount?: number;
}

/** Mes del reporte «Retenciones efectuadas». */
@ArgsType()
export class IrWithholdingsMadeReportArgs {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsInt()
  @Min(2000)
  @Max(2100)
  @Field(() => Int)
  year: number;

  @IsInt()
  @Min(1)
  @Max(12)
  @Field(() => Int)
  month: number;
}

/** Argumentos de `voidIrWithholding`. */
@ArgsType()
export class VoidIrWithholdingArgs {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsString()
  @Length(0, 500)
  @Field(() => String)
  reason: string;
}
