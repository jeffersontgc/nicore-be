import { InputType, Field } from '@nestjs/graphql';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * Alta de un vendedor por parte del dueño de la tienda.
 *
 * Solo pide lo imprescindible para que pueda entrar y vender. El resto de su
 * ficha —contrato, salario, horario, documentos— se completa después desde el
 * módulo de empleados, o no se completa nunca: en un negocio de tres personas
 * obligar a rellenar una nómina para dar de alta a un cajero sobra.
 */
@InputType()
export class CreateSellerInput {
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  @Field(() => String)
  firstname: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  @Field(() => String)
  lastname: string;

  @IsNotEmpty()
  @IsEmail()
  @MaxLength(255)
  @Field(() => String)
  email: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @Field(() => String)
  password: string;

  /** Tienda donde trabaja. TenantGuard verifica que sea del dueño. */
  @IsNotEmpty()
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** Sucursal donde trabaja. Si se omite, queda asignado a la tienda. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeBranchUuid?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Field(() => String, { nullable: true })
  phone?: string;

  /** Código interno del empleado, si el negocio los usa. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Field(() => String, { nullable: true })
  employeeCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  @Field(() => String, { nullable: true })
  identityDocument?: string;
}
