import { Field, InputType } from '@nestjs/graphql';
import { IsIn, IsOptional, IsUUID, Matches } from 'class-validator';

/**
 * Las tipografías que la aplicación sabe pintar.
 *
 * La lista vive acá y no en la base porque es del **frontend**: cada una está
 * declarada con `next/font` en el arranque de la aplicación, y ofrecer una que
 * no lo esté guardaría una preferencia que nadie puede cumplir. Añadir una es
 * declararla allá y sumarla acá; no hace falta migración.
 */
export const FONT_FAMILIES = [
  'geist',
  'inter',
  'ibm-plex-sans',
  'source-sans',
  'nunito-sans',
  'rubik',
] as const;

/**
 * Los fondos que se pueden elegir.
 *
 * Cerrada a propósito: cada uno trae su juego completo de neutros probado
 * contra los textos y los bordes. Ver docs/store-branding.md.
 */
export const BACKGROUNDS = [
  'white',
  'gray',
  'dark',
  'black',
  'system',
] as const;

/**
 * Un color de la paleta de la tienda.
 *
 * Se exige `#rrggbb` completo y no la forma corta: guardar `#fff` y `#ffffff`
 * como cosas distintas obliga a normalizar en cada lectura, y el navegador no
 * es el único que va a leer esto.
 */
const HEX = /^#[0-9a-fA-F]{6}$/;

@InputType()
export class UpdateStoreBrandingInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** El color de la marca: el que toma `bg-primary`. */
  @IsOptional()
  @Matches(HEX, {
    message: 'El color de la marca tiene que ir en formato #rrggbb.',
  })
  @Field(() => String, { nullable: true })
  primaryColor?: string;

  /** El color de los botones de acción. */
  @IsOptional()
  @Matches(HEX, {
    message: 'El color de los botones tiene que ir en formato #rrggbb.',
  })
  @Field(() => String, { nullable: true })
  buttonColor?: string;

  /** La tipografía, por su identificador corto. */
  @IsOptional()
  @IsIn(FONT_FAMILIES, {
    message: 'Esa tipografía no está disponible.',
  })
  @Field(() => String, { nullable: true })
  fontFamily?: string;

  /** El fondo de pantalla, de la lista cerrada. */
  @IsOptional()
  @IsIn(BACKGROUNDS, {
    message: 'Ese fondo no está disponible.',
  })
  @Field(() => String, { nullable: true })
  background?: string;
}
