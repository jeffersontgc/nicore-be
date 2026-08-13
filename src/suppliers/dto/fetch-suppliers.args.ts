import { ArgsType, Field, Int } from '@nestjs/graphql';
import { IsEnum, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { SupplierStatus, SupplierType } from '../../utils/enums';

/** Argumentos de paginación y filtrado para la consulta de proveedores. */
@ArgsType()
export class FetchSuppliersArgs {
  /** Página a consultar (comienza en 1). */
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  /** Cantidad de registros por página. */
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 20 })
  take: number;

  /** Texto de búsqueda (nombre, razón social, código o email). */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  /** Filtro por estado del proveedor. */
  @IsOptional()
  @IsEnum(SupplierStatus)
  @Field(() => SupplierStatus, { nullable: true })
  status?: SupplierStatus;

  /** Filtro por tipo de proveedor. */
  @IsOptional()
  @IsEnum(SupplierType)
  @Field(() => SupplierType, { nullable: true })
  type?: SupplierType;
}
