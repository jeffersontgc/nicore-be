import { InputType, Field } from '@nestjs/graphql';
import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

@InputType()
export class ResetPasswordInput {
  @ApiProperty({ description: 'Token que llegó en el enlace del correo' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  @Field(() => String)
  token: string;

  @ApiProperty({ description: 'Nueva contraseña de al menos 8 caracteres' })
  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  // 72 bytes es el tope real de bcrypt: lo que pase de ahí lo trunca en
  // silencio, y una contraseña que se acepta pero se guarda a medias es peor
  // que una rechazada.
  @MaxLength(72)
  @Field(() => String)
  newPassword: string;
}
