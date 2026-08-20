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

import { PurchaseOrderStatus, PurchaseStatus } from '../../utils/enums';

/** Argumentos comunes de los listados de compra. */
@ArgsType()
export class FetchPurchaseViewArgs {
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
  supplierUuid?: string;

  /** Busca por número propio o por el número que trae el papel del proveedor. */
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
  @Field(() => Int, { defaultValue: 25 })
  take: number;
}

@ArgsType()
export class FetchOrdersViewArgs extends FetchPurchaseViewArgs {
  @IsOptional()
  @IsEnum(PurchaseOrderStatus)
  @Field(() => PurchaseOrderStatus, { nullable: true })
  status?: PurchaseOrderStatus;

  /**
   * Solo los que siguen esperando mercadería.
   *
   * Es el filtro que de verdad se usa: la pregunta no es "enseñame los pedidos"
   * sino "qué le estoy debiendo que me entregue".
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  pendingOnly?: boolean;
}

@ArgsType()
export class FetchInvoicesViewArgs extends FetchPurchaseViewArgs {
  @IsOptional()
  @IsEnum(PurchaseStatus)
  @Field(() => PurchaseStatus, { nullable: true })
  status?: PurchaseStatus;

  /** Solo lo que se debe. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  unpaidOnly?: boolean;

  /** Solo lo vencido. Es la cifra que decide a quién se le paga hoy. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  overdueOnly?: boolean;
}

@ArgsType()
export class FetchReceiptsViewArgs extends FetchPurchaseViewArgs {
  /**
   * Solo lo que llegó y todavía no tiene factura.
   *
   * Es la lista de lo que hay que reclamarle al proveedor, y la que evita pagar
   * dos veces la misma entrega.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  uninvoicedOnly?: boolean;
}
