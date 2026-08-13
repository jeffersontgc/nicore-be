import { ArgsType, Field, Int } from '@nestjs/graphql';
import { IsEnum, IsInt, IsOptional, IsUUID, Min } from 'class-validator';
import { CommissionStatus } from '../../utils/enums';

/** Argumentos de consulta paginada de asientos de comisión. */
@ArgsType()
export class FetchCommissionEntriesArgs {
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

  /** Filtrar por estado del asiento de comisión. */
  @IsOptional()
  @IsEnum(CommissionStatus)
  @Field(() => CommissionStatus, { nullable: true })
  status?: CommissionStatus;

  /**
   * Tienda concreta a consultar. Si se omite, se consultan todas las de la
   * membresía. TenantGuard verifica que la tienda pertenezca al usuario antes
   * de que la consulta se ejecute.
   */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  /** Filtrar por empleado (uuid). */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  employeeUuid?: string;
}
