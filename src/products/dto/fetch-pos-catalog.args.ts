import { ArgsType, Field, Int } from '@nestjs/graphql';
import { IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';

/**
 * Argumentos de la rejilla del punto de venta.
 *
 * `branchUuid` es obligatorio porque la existencia es de la sucursal: la
 * rejilla tiene que decir cuánto queda **aquí**, no en toda la tienda. Una
 * baldosa que dice "hay 40" cuando los 40 están en la otra sucursal hace que se
 * venda algo que no se puede entregar.
 */
@ArgsType()
export class FetchPosCatalogArgs {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  branchUuid: string;

  /** Busca por nombre, SKU o código de barras. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  categoryUuid?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  /**
   * Tope de 120.
   *
   * La rejilla se desplaza; pedir el catálogo entero de una distribuidora para
   * pintar veinte baldosas visibles gasta la batería de la tableta sin que
   * nadie lo note hasta el final del turno.
   */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  @Field(() => Int, { defaultValue: 40 })
  take: number;
}
