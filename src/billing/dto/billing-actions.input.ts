import { Field, InputType } from '@nestjs/graphql';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * Genera los cargos del período para las suscripciones que ya lo cumplieron.
 *
 * Se dispara a mano desde el console. Podría ser una tarea programada, pero
 * mientras el volumen sea de un puñado de tiendas conviene que quede claro
 * quién la corrió y cuándo.
 */
@InputType()
export class GenerateChargesInput {
  /**
   * Solo esta tienda. Sin ella, todas las que corresponda.
   *
   * Sirve para el caso de una tienda que se dio de alta tarde y quedó fuera de
   * la corrida del mes.
   */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  /**
   * Ensayo: calcula y devuelve el resumen **sin escribir nada**.
   *
   * Existe porque esto emite deuda a nombre de clientes reales, y conviene
   * poder mirar el resultado antes de que exista.
   */
  @IsOptional()
  @Field(() => Boolean, { nullable: true, defaultValue: false })
  dryRun?: boolean;
}

/** Suspende una tienda por falta de pago. */
@InputType()
export class SuspendStoreInput {
  @IsNotEmpty()
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /**
   * El motivo lo lee el dueño en su pantalla de suspensión, así que se escribe
   * para él y no para el registro interno. Ahí va también el contacto para
   * regularizar (docs/plans-and-billing.md, sección 8.1).
   */
  @IsNotEmpty()
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  @Field(() => String)
  reason: string;
}

/** Levanta una suspensión a mano, sin esperar a que se salde la deuda. */
@InputType()
export class ReactivateStoreInput {
  @IsNotEmpty()
  @IsUUID()
  @Field(() => String)
  storeUuid: string;
}

/**
 * Anula un cargo emitido por error.
 *
 * No borra: `CANCELLED` deja el rastro de que existió. Un cargo que desaparece
 * es un cargo que nadie puede explicar cuando el cliente pregunte.
 */
@InputType()
export class CancelChargeInput {
  @IsNotEmpty()
  @IsUUID()
  @Field(() => String)
  chargeUuid: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  @Field(() => String)
  reason: string;
}
