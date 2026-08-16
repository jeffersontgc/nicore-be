import { Field, InputType } from '@nestjs/graphql';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

/**
 * Reemplaza la plantilla de módulos de un giro.
 *
 * Se manda **la lista completa**, no altas y bajas sueltas: dos personas
 * editando a la vez con operaciones incrementales dejan una plantilla que no
 * es la que ninguna de las dos quiso. Con la lista entera, la última gana y se
 * ve lo que quedó.
 *
 * Cambiarla **no afecta a las tiendas ya dadas de alta**: sus módulos se
 * copiaron al crearlas. Ver `docs/plans-and-billing.md`, sección 9.
 */
@InputType()
export class SetBusinessTypeModulesInput {
  @IsNotEmpty()
  @IsUUID()
  @Field(() => String)
  businessTypeUuid: string;

  /** Códigos de los módulos que trae la plantilla. Vacío la deja sin ninguno. */
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @Field(() => [String])
  moduleCodes: string[];
}

/**
 * Enciende o apaga un módulo del catálogo.
 *
 * Apagarlo lo saca de las plantillas y del alta, pero **no lo quita a las
 * tiendas que ya lo tienen**: eso sería retirarle en caliente algo que pagó.
 */
@InputType()
export class SetModuleActiveInput {
  @IsNotEmpty()
  @IsString()
  @MaxLength(50)
  @Field(() => String)
  code: string;

  @IsBoolean()
  @Field(() => Boolean)
  isActive: boolean;
}

/** Enciende o apaga un tipo de negocio para las altas nuevas. */
@InputType()
export class SetBusinessTypeActiveInput {
  @IsNotEmpty()
  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsBoolean()
  @Field(() => Boolean)
  isActive: boolean;
}
