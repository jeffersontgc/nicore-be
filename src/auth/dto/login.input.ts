import { InputType, Field } from '@nestjs/graphql';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

@InputType()
export class LoginInput {
  @ApiProperty({ description: 'Correo electrónico', example: 'ana@tienda.com' })
  @IsNotEmpty()
  @IsEmail()
  @Field(() => String)
  email: string;

  @ApiProperty({ description: 'Contraseña' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(72)
  @Field(() => String)
  password: string;

  @ApiPropertyOptional({
    description:
      'Cuenta con la que abrir la sesión. Solo hace falta si el usuario pertenece a varias; si se omite se usa la primera activa',
  })
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  tenantUuid?: string;

  @ApiPropertyOptional({
    description: 'Nombre del dispositivo, para identificar la sesión',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Field(() => String, { nullable: true })
  deviceName?: string;
}
