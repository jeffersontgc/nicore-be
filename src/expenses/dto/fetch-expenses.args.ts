import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { ExpenseStatus } from '../../utils/enums';

/** Argumentos de consulta paginada de gastos. */
@ArgsType()
export class FetchExpensesArgs {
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

  /** Texto de búsqueda por número de gasto, descripción o referencia. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  /** Filtrar por estado del gasto. */
  @IsOptional()
  @IsEnum(ExpenseStatus)
  @Field(() => ExpenseStatus, { nullable: true })
  status?: ExpenseStatus;

  /**
   * Tienda concreta a consultar. Si se omite, se consultan todas las de la
   * membresía. TenantGuard verifica que la tienda pertenezca al usuario antes
   * de que la consulta se ejecute.
   */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;
}
