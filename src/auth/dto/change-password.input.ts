import { InputType, Field } from '@nestjs/graphql';
import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

@InputType()
export class ChangePasswordInput {
  @ApiProperty({ description: 'Contraseña actual' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(72)
  @Field(() => String)
  currentPassword: string;

  @ApiProperty({ description: 'Nueva contraseña de al menos 8 caracteres' })
  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @Field(() => String)
  newPassword: string;
}
