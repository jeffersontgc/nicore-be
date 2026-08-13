import { InputType, Field } from '@nestjs/graphql';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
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
    description: 'Nombre del dispositivo, para identificar la sesión',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Field(() => String, { nullable: true })
  deviceName?: string;
}
