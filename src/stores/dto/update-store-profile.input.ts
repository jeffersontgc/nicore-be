import { Field, InputType } from '@nestjs/graphql';
import {
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
} from 'class-validator';

/**
 * Los datos de la tienda que el dueño mantiene.
 *
 * Todo opcional menos el uuid: la pantalla manda solo lo que cambió, y así un
 * campo que no se toca no puede borrarse por venir vacío en el formulario.
 */
@InputType()
export class UpdateStoreProfileInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsOptional()
  @IsString()
  @Length(2, 150)
  @Field(() => String, { nullable: true })
  name?: string;

  @IsOptional()
  @IsString()
  @Length(0, 200)
  @Field(() => String, { nullable: true })
  legalName?: string;

  /**
   * RUC o cédula. Se admite con guiones porque es como está impreso en el
   * papel, y obligar a teclearlo sin ellos es pedirle al dueño que traduzca.
   */
  @IsOptional()
  @IsString()
  @Length(0, 30)
  @Matches(/^[0-9A-Za-z-]*$/, {
    message: 'El RUC solo lleva números, letras y guiones.',
  })
  @Field(() => String, { nullable: true })
  taxId?: string;

  @IsOptional()
  @IsEmail({}, { message: 'Ese correo no parece un correo.' })
  @Length(0, 150)
  @Field(() => String, { nullable: true })
  email?: string;

  @IsOptional()
  @IsString()
  @Length(0, 40)
  @Field(() => String, { nullable: true })
  phone?: string;

  @IsOptional()
  @IsString()
  @Length(0, 400)
  @Field(() => String, { nullable: true })
  address?: string;
}
