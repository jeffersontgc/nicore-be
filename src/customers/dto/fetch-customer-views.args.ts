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

import { CustomerStatus, CustomerType } from '../../utils/enums';

/** Base común de las pantallas de clientes. */
@ArgsType()
export class FetchCustomerViewArgs {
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

/** El directorio de clientes. */
@ArgsType()
export class FetchCustomerDirectoryArgs extends FetchCustomerViewArgs {
  @IsOptional()
  @IsEnum(CustomerStatus)
  @Field(() => CustomerStatus, { nullable: true })
  status?: CustomerStatus;

  @IsOptional()
  @IsEnum(CustomerType)
  @Field(() => CustomerType, { nullable: true })
  type?: CustomerType;

  /** Solo a los que se les fía. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  creditOnly?: boolean;

  /** Solo los que deben algo. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  withDebtOnly?: boolean;
}

/**
 * La lista de cobranza.
 *
 * Separada del directorio aunque lea las mismas tablas: la pregunta es otra. El
 * directorio es "quiénes son mis clientes"; esta es "a quién le cobro hoy", y
 * eso cambia el orden, los filtros y las columnas.
 */
@ArgsType()
export class FetchDebtorsArgs extends FetchCustomerViewArgs {
  /** Solo los que ya se pasaron de la fecha. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  overdueOnly?: boolean;

  /** Los que fiaron en esta sucursal. La deuda sigue siendo de la tienda. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  /** Deuda de al menos tantos días. Para separar lo viejo de lo de ayer. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Field(() => Int, { nullable: true })
  minimumAgeDays?: number;
}

/** El estado de cuenta de un cliente. */
@ArgsType()
export class FetchCustomerStatementArgs extends FetchCustomerViewArgs {
  @IsUUID()
  @Field(() => String)
  customerUuid: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;

  /** Solo los cargos que siguen sin saldar. Es la lista de lo que se le cobra. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  openChargesOnly?: boolean;
}

/** Las compras de un cliente. */
@ArgsType()
export class FetchCustomerSalesArgs extends FetchCustomerViewArgs {
  @IsUUID()
  @Field(() => String)
  customerUuid: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;

  /** Solo las fiadas. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  creditOnly?: boolean;
}
