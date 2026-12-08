import { Field, InputType } from '@nestjs/graphql';
import { IsEmail, IsOptional, IsString, IsUUID, Length } from 'class-validator';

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
   * RUC o cédula. Se admite al teclear con guiones, espacios o minúsculas
   * (como está impreso en el papel) y se guarda normalizado. El formato de 14
   * caracteres lo valida el servicio, solo cuando el valor cambia.
   */
  @IsOptional()
  @IsString()
  @Length(0, 30)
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
