import { InputType, Field } from '@nestjs/graphql';
import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

@InputType()
export class RegisterInput {
  @ApiProperty({ description: 'Nombre del usuario', example: 'Ana' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  @Field(() => String)
  firstname: string;

  @ApiProperty({ description: 'Apellido del usuario', example: 'Pérez' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  @Field(() => String)
  lastname: string;

  @ApiProperty({
    description: 'Correo electrónico único',
    example: 'ana@tienda.com',
  })
  @IsNotEmpty()
  @IsEmail()
  @MaxLength(255)
  @Field(() => String)
  email: string;

  @ApiProperty({ description: 'Contraseña de al menos 8 caracteres' })
  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @Field(() => String)
  password: string;

  @ApiProperty({ description: 'Teléfono de contacto', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Field(() => String, { nullable: true })
  phone?: string;
}
