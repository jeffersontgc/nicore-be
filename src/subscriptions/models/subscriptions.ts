import { Field, Int, ObjectType } from '@nestjs/graphql';

/**
 * Límite ya resuelto para una tienda: lo que de verdad se le aplica después
 * de superponer su ajuste propio sobre el del plan.
 *
 * Se expone como lista de pares y no como un objeto con campos fijos porque
 * las claves viven en la base (`plan_limits`, `store_limits`): añadir
 * `max_branches_por_ciudad` mañana no debería tocar el esquema GraphQL.
 *
 * `value` nulo significa **sin tope**, no cero. Quien lo consuma debe tratar
 * el nulo como "no comprobar", nunca como "no puede crear ninguno".
 */
@ObjectType()
export class EffectiveLimit {
  /** Clave del límite (ej. `max_products`). */
  @Field(() => String) key: string;

  /** Valor aplicable. Nulo = sin tope. */
  @Field(() => Int, { nullable: true }) value: number | null;
}
