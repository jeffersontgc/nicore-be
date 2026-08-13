import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { SalesOrderStatus } from '../../utils/enums';

/** Argumentos de consulta paginada de órdenes de venta. */
@ArgsType()
export class FetchSalesOrdersArgs {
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

  /** Texto de búsqueda por número de orden. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  /** Filtrar por estado de la orden. */
  @IsOptional()
  @IsEnum(SalesOrderStatus)
  @Field(() => SalesOrderStatus, { nullable: true })
  status?: SalesOrderStatus;

  /**
   * Tienda concreta a consultar. Si se omite, se consultan todas las de la
   * membresía. TenantGuard verifica que la tienda pertenezca al usuario antes
   * de que la consulta se ejecute.
   */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  /** Filtrar por cliente (uuid). */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  customerUuid?: string;
}
