import { Field, Float, InputType } from '@nestjs/graphql';
import { IsNumber, IsOptional, IsString, Length, Min } from 'class-validator';

/**
 * Pedido de retención IR embebido en las mutaciones de compras y gastos.
 * Ausente = no retener. El monto nunca viaja: es `round2(base × alícuota)` y
 * lo calcula el servidor.
 */
@InputType()
export class IrWithholdingInput {
  /** Código del catálogo. Nulo = el del proveedor o, si no tiene, el `22`. */
  @IsOptional()
  @IsString()
  @Length(1, 10)
  @Field(() => String, { nullable: true })
  code?: string;

  /**
   * Base de la retención. Nula = el subtotal del documento (sin IVA ni ISC),
   * calculado en el servidor. Mandarla solo si el usuario la cambió.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Field(() => Float, { nullable: true })
  baseAmount?: number;

  /**
   * Motivo (≥ 4 caracteres). Obligatorio si la base difiere del subtotal o si
   * se retiene a un proveedor de cuota fija o exento.
   */
  @IsOptional()
  @IsString()
  @Length(0, 500)
  @Field(() => String, { nullable: true })
  reason?: string;
}
