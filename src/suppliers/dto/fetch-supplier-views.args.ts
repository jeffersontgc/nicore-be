import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

import { SupplierStatus, SupplierType } from '../../utils/enums';

/** Base común de las pantallas de proveedores. */
@ArgsType()
export class FetchSupplierViewArgs {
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

  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;
}

/** El directorio. */
@ArgsType()
export class FetchSupplierDirectoryArgs extends FetchSupplierViewArgs {
  @IsOptional()
  @IsEnum(SupplierStatus)
  @Field(() => SupplierStatus, { nullable: true })
  status?: SupplierStatus;

  @IsOptional()
  @IsEnum(SupplierType)
  @Field(() => SupplierType, { nullable: true })
  type?: SupplierType;

  /** Solo a quienes se les debe: la lista de lo que hay que resolver. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  withDebtOnly?: boolean;

  /** Solo los que tienen algo vencido. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  overdueOnly?: boolean;
}

/** Los productos que surte un proveedor. */
@ArgsType()
export class FetchSupplierProductsArgs extends FetchSupplierViewArgs {
  @IsUUID()
  @Field(() => String)
  supplierUuid: string;

  /** Sucursal de la que se lee la existencia. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  preferredOnly?: boolean;
}

/** El estado de cuenta. */
@ArgsType()
export class FetchSupplierStatementArgs extends FetchSupplierViewArgs {
  @IsUUID()
  @Field(() => String)
  supplierUuid: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;
}
