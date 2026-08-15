import { ObjectType, Field, Int, Float } from '@nestjs/graphql';

import { PlatformPaymentMethod } from '../../utils/enums';
import { PlatformCharge } from '../entities/platform-charge.entity';

@ObjectType()
export class PlatformChargesPaginated {
  @Field(() => [PlatformCharge]) data: PlatformCharge[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}

/**
 * Una fila de la lista de mora.
 *
 * No es la entidad `PlatformCharge` porque la mora se mira **por tienda**, no
 * por cargo: una tienda con tres meses sin pagar es un problema, no tres. La
 * fila agrega todos sus cargos vencidos y trae lo que hace falta para decidir
 * sin abrir otra pantalla — cuánto debe y desde cuándo.
 */
@ObjectType()
export class OverdueStore {
  @Field(() => String) storeUuid: string;
  @Field(() => String) storeName: string;

  /** Nombre del plan contratado. */
  @Field(() => String) plan: string;

  /** Suma de los saldos pendientes de todos sus cargos vencidos. */
  @Field(() => Float) totalDue: number;

  /** Días transcurridos desde el vencimiento más antiguo sin saldar. */
  @Field(() => Int) daysOverdue: number;

  /** Vencimiento más antiguo sin saldar. */
  @Field(() => String) oldestDueDate: string;
}

@ObjectType()
export class OverdueStoresPaginated {
  @Field(() => [OverdueStore]) data: OverdueStore[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}

/** Cuánto entró por cada forma de cobro en el corte. */
@ObjectType()
export class CollectionMethodTotal {
  @Field(() => PlatformPaymentMethod) method: PlatformPaymentMethod;
  @Field(() => Float) total: number;
  @Field(() => Int) paymentCount: number;
}

/**
 * Corte de recaudación de un período: lo que hay que cuadrar contra el
 * efectivo en mano. El desglose por método importa porque solo el efectivo se
 * cuenta a mano; transferencias y cheques se concilian contra el banco.
 */
@ObjectType()
export class CollectionSummary {
  @Field(() => String) dateFrom: string;
  @Field(() => String) dateTo: string;

  @Field(() => Float) totalCollected: number;
  @Field(() => Int) paymentCount: number;

  @Field(() => [CollectionMethodTotal]) byMethod: CollectionMethodTotal[];
}
