import { ArgsType, Field, Int } from '@nestjs/graphql';
import { IsEnum, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { CustomerStatus, CustomerType } from '../../utils/enums';

/** Argumentos de consulta paginada de clientes. */
@ArgsType()
export class FetchCustomersArgs {
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 20 })
  take: number;

  /** Búsqueda por nombres, razón social, email o documento. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  /** Filtro por estado del cliente. */
  @IsOptional()
  @IsEnum(CustomerStatus)
  @Field(() => CustomerStatus, { nullable: true })
  status?: CustomerStatus;

  /** Filtro por tipo de cliente. */
  @IsOptional()
  @IsEnum(CustomerType)
  @Field(() => CustomerType, { nullable: true })
  type?: CustomerType;
}
