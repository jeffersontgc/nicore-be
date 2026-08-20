import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

import {
  InventoryMovementType,
  InventoryTransferStatus,
} from '../../utils/enums';

/** Argumentos de la pantalla de existencias. */
@ArgsType()
export class FetchStockArgs {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  /** Busca por nombre, SKU o código de barras. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  categoryUuid?: string;

  /**
   * Solo lo que está en o por debajo del mínimo.
   *
   * Cuando la variante tiene mínimo fijado se compara contra él; cuando no, se
   * usa cinco, que es el mismo umbral que avisa la rejilla del punto de venta.
   * Un mínimo por producto es mejor que un número global, pero exigirlo antes
   * de poder usar el filtro lo dejaría inservible hasta que alguien configure
   * quinientas variantes.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  lowStock?: boolean;

  /** Solo lo agotado. Es la pregunta más urgente de las dos. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  outOfStock?: boolean;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  @IsInt()
  @Min(1)
  @Max(100)
  @Field(() => Int, { defaultValue: 25 })
  take: number;
}

/** Argumentos del libro de inventario. */
@ArgsType()
export class FetchLedgerArgs {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  variantUuid?: string;

  @IsOptional()
  @IsEnum(InventoryMovementType)
  @Field(() => InventoryMovementType, { nullable: true })
  movementType?: InventoryMovementType;

  /** Busca por nombre de producto o SKU. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  @IsInt()
  @Min(1)
  @Max(100)
  @Field(() => Int, { defaultValue: 50 })
  take: number;
}

/** Argumentos comunes de los listados de documentos de inventario. */
@ArgsType()
export class FetchInventoryDocumentsArgs {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  @IsOptional()
  @IsEnum(InventoryTransferStatus)
  @Field(() => InventoryTransferStatus, { nullable: true })
  status?: InventoryTransferStatus;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  @IsInt()
  @Min(1)
  @Max(100)
  @Field(() => Int, { defaultValue: 25 })
  take: number;
}
