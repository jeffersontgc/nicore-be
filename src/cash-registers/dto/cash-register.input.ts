import { Field, InputType } from '@nestjs/graphql';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
} from 'class-validator';

/** Alta de una caja registradora. */
@InputType()
export class CreateCashRegisterInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** Sucursal donde está el mueble. La caja siempre vive en una sucursal. */
  @IsUUID()
  @Field(() => String)
  branchUuid: string;

  @IsString()
  @Length(2, 100)
  @Field(() => String)
  name: string;

  /**
   * Código corto, único dentro de la sucursal.
   *
   * Se restringe a letras, números y guiones porque acaba impreso en tickets y
   * usado en reportes: un código con espacios o acentos se copia mal a mano y
   * se rompe al exportarlo.
   */
  @IsString()
  @Length(1, 50)
  @Matches(/^[A-Za-z0-9-]+$/, {
    message: 'El código solo admite letras, números y guiones.',
  })
  @Field(() => String)
  code: string;
}

/**
 * Cambios sobre una caja existente.
 *
 * No se puede mover de sucursal: sus turnos y sus arqueos ya están contados en
 * la sucursal donde ocurrieron, y cambiarla reescribiría el pasado. Si la caja
 * se mudó de verdad, se desactiva y se crea otra.
 */
@InputType()
export class UpdateCashRegisterInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  @IsOptional()
  @IsString()
  @Length(2, 100)
  @Field(() => String, { nullable: true })
  name?: string;

  @IsOptional()
  @IsString()
  @Length(1, 50)
  @Matches(/^[A-Za-z0-9-]+$/, {
    message: 'El código solo admite letras, números y guiones.',
  })
  @Field(() => String, { nullable: true })
  code?: string;

  /**
   * Desactivar en vez de borrar.
   *
   * Una caja con turnos cerrados no se puede eliminar sin llevarse el
   * historial por delante; desactivarla la saca del punto de venta y deja los
   * arqueos donde están.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isActive?: boolean;
}
