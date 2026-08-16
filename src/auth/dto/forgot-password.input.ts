import { InputType, Field } from '@nestjs/graphql';
import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, MaxLength } from 'class-validator';

@InputType()
export class ForgotPasswordInput {
  @ApiProperty({
    description: 'Correo de la cuenta que olvidó su contraseña',
    example: 'vos@tutienda.ni',
  })
  @IsNotEmpty()
  @IsEmail({}, { message: 'Escribí un correo válido' })
  @MaxLength(255)
  @Field(() => String)
  email: string;
}
