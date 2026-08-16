import { ObjectType, Field, Int, Float } from '@nestjs/graphql';

import { ChargeStatus, PlatformPaymentMethod } from '../../utils/enums';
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

/**
 * Una fila del listado de pagos cobrados.
 *
 * Modelo propio y no la entidad `PlatformPayment`: lo que se mira en
 * recaudación es el pago **con la tienda y el período que saldó**, y con la
 * entidad harían falta dos relaciones más por fila.
 */
@ObjectType()
export class PlatformPaymentRow {
  @Field(() => String) uuid: string;
  @Field(() => String) storeUuid: string;
  @Field(() => String) storeName: string;
  /** Cargo que saldó, para poder abrirlo desde el listado. */
  @Field(() => String) chargeUuid: string;
  @Field(() => Float) amount: number;
  @Field(() => String) currencyCode: string;
  @Field(() => PlatformPaymentMethod) method: PlatformPaymentMethod;
  @Field(() => String) paidAt: string;
  @Field(() => String, { nullable: true }) receiptNumber?: string | null;
  @Field(() => String, { nullable: true }) notes?: string | null;
  /** Período que cubría el cargo. Es lo que el cliente discute. */
  @Field(() => String) periodStart: string;
  @Field(() => String) periodEnd: string;
}

@ObjectType()
export class PlatformPaymentsPaginated {
  @Field(() => [PlatformPaymentRow]) data: PlatformPaymentRow[];
  @Field(() => Int) total: number;
  /** Suma de **todo** el filtro, no solo de la página que se está viendo. */
  @Field(() => Float) totalAmount: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}

/** Lo que hizo —o haría— una corrida de generación de cargos. */
@ObjectType()
export class ChargeGenerationResult {
  /** `true` si fue un ensayo y no se escribió nada. */
  @Field(() => Boolean) dryRun: boolean;
  @Field(() => Int) generated: number;
  @Field(() => Float) totalAmount: number;
  /**
   * Suscripciones que se saltaron por no tener precio: ni pactado ni de lista.
   * Se informan en vez de emitir un cargo en cero, que nadie iría a cobrar.
   */
  @Field(() => Int) skippedWithoutPrice: number;
  /** Trials vencidos que pasaron a cobrar con esta corrida. */
  @Field(() => Int) trialsConverted: number;
  @Field(() => [ChargeGenerationRow]) rows: ChargeGenerationRow[];
}

@ObjectType()
export class ChargeGenerationRow {
  @Field(() => String) storeUuid: string;
  @Field(() => String) storeName: string;
  @Field(() => Float) amount: number;
  @Field(() => String) periodStart: string;
  @Field(() => String) periodEnd: string;
  @Field(() => String) dueDate: string;
}

/**
 * Una fila del listado global de cargos.
 *
 * Modelo propio y no la entidad `PlatformCharge` porque lo que se mira en
 * cobranza es el cargo **con su tienda, su plan y cuánto falta**: el saldo
 * pendiente y los días de vencido son lo que decide a quién se llama, y
 * calcularlos en el cliente daría un número distinto por pantalla.
 */
@ObjectType()
export class ChargeListRow {
  @Field(() => String) uuid: string;
  @Field(() => String) storeUuid: string;
  @Field(() => String) storeName: string;
  @Field(() => String, { nullable: true }) planName?: string | null;
  @Field(() => Float) amount: number;
  @Field(() => Float) paidAmount: number;
  /** Lo que falta por cobrar: `amount - paidAmount`. */
  @Field(() => Float) pending: number;
  @Field(() => String) currencyCode: string;
  @Field(() => ChargeStatus) status: ChargeStatus;
  @Field(() => String) periodStart: string;
  @Field(() => String) periodEnd: string;
  @Field(() => String) dueDate: string;
  /** Días desde el vencimiento. Cero o negativo si todavía no venció. */
  @Field(() => Int) daysOverdue: number;
  @Field(() => String, { nullable: true }) issuedAt?: string | null;
}

@ObjectType()
export class ChargeListPaginated {
  @Field(() => [ChargeListRow]) data: ChargeListRow[];
  @Field(() => Int) total: number;
  /** Saldo pendiente de **todo** el filtro, no solo de la página visible. */
  @Field(() => Float) totalPending: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}

/** Lo que movió una puesta al día de los estados de mora. */
@ObjectType()
export class OverdueRefreshResult {
  @Field(() => Int) chargesMarkedOverdue: number;
  @Field(() => Int) storesMarkedOverdue: number;
  /** Volvieron a `ACTIVE` porque ya no tienen cargos vencidos. */
  @Field(() => Int) storesBackToActive: number;
}
