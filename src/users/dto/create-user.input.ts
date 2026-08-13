import { InputType, Field } from '@nestjs/graphql';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

@InputType()
export class CreateUserInput {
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

  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Field(() => String, { nullable: true })
  phone?: string;

  /** Código del rol de la membresía. Si se omite se usa OWNER. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Field(() => String, { nullable: true })
  roleCode?: string;
}
