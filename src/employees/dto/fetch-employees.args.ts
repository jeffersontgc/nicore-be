import { ArgsType, Field, Int } from '@nestjs/graphql';
import { IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';

/** Argumentos para listar empleados de una tienda con paginación y búsqueda. */
@ArgsType()
export class FetchEmployeesArgs {
  /** Tienda a la que pertenecen los empleados. */
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number = 1;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 20 })
  take: number = 20;

  /** Búsqueda por nombre, apellido o código de empleado. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  /** Filtro por estado del empleado (ej. ACTIVE). */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  status?: string;
}
