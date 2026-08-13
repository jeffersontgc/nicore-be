import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { ProductStatus } from '../../utils/enums';

/** Argumentos de consulta paginada de productos. */
@ArgsType()
export class FetchProductsArgs {
  /** Página a consultar (1-indexada). */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  /** Cantidad de registros por página. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 20 })
  take: number;

  /** Texto de búsqueda por nombre. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  /**
   * Tienda concreta a consultar. Si se omite, se consultan todas las de la
   * membresía. TenantGuard verifica que la tienda pertenezca al usuario antes
   * de que la consulta se ejecute.
   */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  /** Filtrar por categoría (uuid). */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  categoryUuid?: string;

  /** Filtrar por marca (uuid). */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  brandUuid?: string;

  /** Filtrar por estado del producto. */
  @IsOptional()
  @IsEnum(ProductStatus)
  @Field(() => ProductStatus, { nullable: true })
  status?: ProductStatus;
}
