import { ObjectType, Field, Int, Float } from '@nestjs/graphql';

import { SubscriptionStatus, PlatformPaymentMethod } from '../../utils/enums';

/** Cuántas tiendas hay y en qué estado comercial. */
@ObjectType()
export class PortfolioCounts {
  @Field(() => Int) total: number;
  @Field(() => Int) trial: number;
  @Field(() => Int) active: number;
  @Field(() => Int) overdue: number;
  @Field(() => Int) suspended: number;
  @Field(() => Int) cancelled: number;

  /** Altas dentro del mes en curso. */
  @Field(() => Int) newThisMonth: number;
}

/**
 * Dinero de un período.
 *
 * `charged` y `collected` responden preguntas distintas y no tienen por qué
 * coincidir: se cobra en un mes lo emitido en otro. Mostrar solo uno de los dos
 * hace creer que falta plata cuando lo que hay es desfase.
 */
@ObjectType()
export class CollectionsSummary {
  /** Emitido: suma de los cargos del período. */
  @Field(() => Float) charged: number;

  /** Cobrado: suma de los pagos recibidos dentro del período. */
  @Field(() => Float) collected: number;

  /** Saldo pendiente de los cargos del período. */
  @Field(() => Float) pending: number;

  @Field(() => Int) chargeCount: number;
  @Field(() => Int) paymentCount: number;
}

/** La mora, resumida. El detalle está en `overdueStores`. */
@ObjectType()
export class OverdueSummary {
  @Field(() => Int) storeCount: number;
  @Field(() => Float) amount: number;

  /** Días de la deuda más vieja sin saldar. */
  @Field(() => Int) oldestDays: number;
}

/** Trials vivos y los que hay que atender pronto. */
@ObjectType()
export class TrialSummary {
  @Field(() => Int) active: number;

  /** Vencen dentro de la ventana consultada. */
  @Field(() => Int) endingSoon: number;

  /** Vencidos sin haberse convertido ni cancelado. */
  @Field(() => Int) expired: number;
}

/**
 * Portada del console: lo que se mira al abrir, en una sola consulta.
 *
 * Deliberadamente corta. El detalle vive en las consultas de cada sección, para
 * que abrir el panel no arrastre todo el histórico.
 */
@ObjectType()
export class ConsoleOverview {
  @Field(() => PortfolioCounts) portfolio: PortfolioCounts;

  /** Del mes en curso, en la zona horaria de la plataforma. */
  @Field(() => CollectionsSummary) collections: CollectionsSummary;

  @Field(() => OverdueSummary) overdue: OverdueSummary;
  @Field(() => TrialSummary) trials: TrialSummary;

  /** Ingreso recurrente mensual: lo pactado con las tiendas vigentes. */
  @Field(() => Float) monthlyRecurring: number;

  @Field(() => Date) generatedAt: Date;
}

// ─── Cartera ────────────────────────────────────────────────────────────────

@ObjectType()
export class PlanBreakdownRow {
  @Field(() => String) planCode: string;
  @Field(() => String) planName: string;
  @Field(() => Int) storeCount: number;

  /** Suma de lo pactado, que puede diferir del precio de lista. */
  @Field(() => Float) monthlyValue: number;
}

@ObjectType()
export class StatusBreakdownRow {
  @Field(() => SubscriptionStatus) status: SubscriptionStatus;
  @Field(() => Int) storeCount: number;
  @Field(() => Float) monthlyValue: number;
}

@ObjectType()
export class BusinessTypeBreakdownRow {
  @Field(() => String) code: string;
  @Field(() => String) name: string;
  @Field(() => Int) storeCount: number;
}

/** Sub-página de cartera: la misma población, cortada de tres formas. */
@ObjectType()
export class ConsolePortfolio {
  @Field(() => [PlanBreakdownRow]) byPlan: PlanBreakdownRow[];
  @Field(() => [StatusBreakdownRow]) byStatus: StatusBreakdownRow[];
  @Field(() => [BusinessTypeBreakdownRow])
  byBusinessType: BusinessTypeBreakdownRow[];

  @Field(() => Int) total: number;
  @Field(() => Float) monthlyRecurring: number;
}

// ─── Cobranza ───────────────────────────────────────────────────────────────

@ObjectType()
export class PaymentMethodRow {
  @Field(() => PlatformPaymentMethod) method: PlatformPaymentMethod;
  @Field(() => Float) amount: number;
  @Field(() => Int) count: number;
}

@ObjectType()
export class ChargeStatusRow {
  @Field(() => String) status: string;
  @Field(() => Int) count: number;
  @Field(() => Float) amount: number;
}

/** Sub-página de cobranza para un rango de fechas. */
@ObjectType()
export class ConsoleCollections {
  @Field(() => CollectionsSummary) summary: CollectionsSummary;
  @Field(() => [PaymentMethodRow]) byMethod: PaymentMethodRow[];
  @Field(() => [ChargeStatusRow]) byChargeStatus: ChargeStatusRow[];

  @Field(() => Date) from: Date;
  @Field(() => Date) to: Date;
}

// ─── Evolución ──────────────────────────────────────────────────────────────

@ObjectType()
export class GrowthPoint {
  /** Mes en formato `YYYY-MM`, en la zona horaria de la plataforma. */
  @Field(() => String) month: string;

  @Field(() => Int) newStores: number;
  @Field(() => Int) churnedStores: number;
  @Field(() => Float) charged: number;
  @Field(() => Float) collected: number;
}

/** Sub-página de evolución: una fila por mes, sin huecos. */
@ObjectType()
export class ConsoleGrowth {
  @Field(() => [GrowthPoint]) points: GrowthPoint[];
}

// ─── Trials por vencer ──────────────────────────────────────────────────────

@ObjectType()
export class TrialEndingRow {
  @Field(() => String) storeUuid: string;
  @Field(() => String) storeName: string;
  @Field(() => String) planName: string;
  @Field(() => Date) trialEndsAt: Date;

  /** Negativo si ya venció. */
  @Field(() => Int) daysLeft: number;
}
