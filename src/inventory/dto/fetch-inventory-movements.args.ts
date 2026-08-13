import { ArgsType, Field, Int } from '@nestjs/graphql';
import { IsInt, IsOptional, IsUUID, Min } from 'class-validator';

/** Argumentos de consulta paginada de movimientos de inventario. */
@ArgsType()
export class FetchInventoryMovementsArgs {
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

  /** Filtrar por variante de producto (uuid). */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  productVariantUuid?: string;

  /** Filtrar por sucursal (uuid). */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeBranchUuid?: string;
}
