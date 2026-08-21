import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsBoolean,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * Los filtros del historial de devoluciones.
 *
 * Pocos y de trabajo: quién la hizo, de qué cliente, en qué rango, y si salió de
 * la caja o solo bajó deuda. Esa última es la que separa "cuánto devolvimos" de
 * "cuánta plata salió", que son dos preguntas distintas y la segunda es la que
 * hace cuadrar la gaveta.
 */
@ArgsType()
export class FetchSaleReturnsArgs {
  /** Lo lee TenantGuard para verificar el alcance antes del servicio. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  /** Por número de devolución, número de venta o nombre del cliente. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Field(() => String, { nullable: true })
  search?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  customerUuid?: string;

  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  to?: string;

  /** Solo las que sacaron efectivo de la gaveta. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  cashOnly?: boolean;

  /** Solo las que bajaron deuda sin entregar plata. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  againstDebtOnly?: boolean;

  @IsInt()
  @Min(1)
  @Field(() => Int)
  page: number;

  @IsInt()
  @Min(1)
  @Max(100)
  @Field(() => Int)
  take: number;
}
