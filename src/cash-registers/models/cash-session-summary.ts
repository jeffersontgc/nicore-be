import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

import { CashSessionStatus } from '../../utils/enums';

/**
 * El arqueo de un turno.
 *
 * Está partido en dos mitades y esa partición es el punto: arriba lo que
 * **está en la gaveta**, abajo lo que se registró en el turno pero no la tocó.
 * Sumarlas es el error clásico del cierre —la tarjeta no se cuenta, la venta
 * fiada tampoco— y por eso viajan en campos distintos y no en un total.
 *
 * El esperado lo calcula el servidor a partir de `cash_movements`. Nunca se
 * acepta del cliente: sería dejar que la pantalla decida si la caja cuadró.
 */
@ObjectType()
export class CashSessionSummary {
  @Field(() => String) sessionUuid: string;
  @Field(() => CashSessionStatus) status: CashSessionStatus;
  @Field(() => Date) openedAt: Date;
  @Field(() => String) openedByName: string;
  @Field(() => String) cashRegisterName: string;
  @Field(() => String) branchName: string;

  // ─── En la gaveta ──────────────────────────────────────────────────────

  /** Fondo con el que se abrió el turno. */
  @Field(() => Float) openingAmount: number;

  /** Solo la parte de las ventas que se pagó en efectivo. */
  @Field(() => Float) cashSales: number;

  /** Abonos a fiado. Entran a la caja sin ser venta de este turno. */
  @Field(() => Float) creditPayments: number;

  /** Ingresos de cambio. */
  @Field(() => Float) deposits: number;

  /** Retiros del dueño. Se guardan positivos y restan. */
  @Field(() => Float) withdrawals: number;

  /** Devoluciones pagadas en efectivo. Se guardan positivas y restan. */
  @Field(() => Float) refunds: number;

  /** Correcciones de conteo, con su signo. */
  @Field(() => Float) adjustments: number;

  /** `fondo + ventas + abonos + ingresos + ajustes − retiros − devoluciones`. */
  @Field(() => Float) expectedAmount: number;

  // ─── Fuera de la gaveta ────────────────────────────────────────────────

  /** Se muestra en el cierre, pero no se cuenta: se concilia con el banco. */
  @Field(() => Float) cardSales: number;

  @Field(() => Float) transferSales: number;

  /** Lo que se fió en el turno. No entró nada. */
  @Field(() => Float) creditSales: number;

  @Field(() => Int) saleCount: number;
}
