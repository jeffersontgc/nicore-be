import { ArgsType, Field, InputType, Int } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/** Contraseña mínima del personal de plataforma. */
export const PLATFORM_PASSWORD_MIN = 12;

@ArgsType()
export class FetchPlatformUsersArgs {
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number = 1;

  @IsInt()
  @Min(1)
  @Max(100)
  @Field(() => Int, { defaultValue: 20 })
  take: number = 20;

  /** Busca por nombre o correo. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Field(() => String, { nullable: true })
  search?: string;
}

/**
 * Alta de personal de Nicore.
 *
 * Existe para no depender del seeder (`yarn seed:system`) cuando haya alguien
 * más. La contraseña mínima es de **doce** caracteres y no de ocho como la de
 * un dueño de tienda: esta cuenta abre la administración de todos los negocios
 * a la vez.
 */
@InputType()
export class CreatePlatformUserInput {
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
  @MinLength(PLATFORM_PASSWORD_MIN)
  @MaxLength(72)
  @Field(() => String)
  password: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Field(() => String, { nullable: true })
  phone?: string;
}

/**
 * Activa o desactiva una cuenta de plataforma.
 *
 * Se desactiva en vez de borrarse: sus acciones quedan en el registro de
 * auditoría, y un usuario borrado deja ese registro apuntando a nadie.
 */
@InputType()
export class SetPlatformUserActiveInput {
  @IsNotEmpty()
  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsBoolean()
  @Field(() => Boolean)
  isActive: boolean;
}
