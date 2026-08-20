import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

/**
 * El resumen de comisiones de una persona en un rango.
 *
 * Las cuatro cifras son las cuatro etapas: lo que ganó y nadie revisó, lo que
 * está autorizado, lo que ya se le pagó, y lo que se le descontó por
 * devoluciones. Sumarlas en una sola sería esconder justo lo que hay que decidir.
 */
@ObjectType()
export class CommissionSummaryRow {
  @Field(() => String) employeeUuid: string;
  @Field(() => String) employeeName: string;
  @Field(() => String, { nullable: true }) employeeCode: string | null;
  @Field(() => String, { nullable: true }) planName: string | null;
  @Field(() => String, { nullable: true }) planUuid: string | null;

  /** Devengado y sin revisar. */
  @Field(() => Float) pending: number;
  /** Autorizado y sin liquidar. */
  @Field(() => Float) approved: number;
  /** Ya pagado en el rango. */
  @Field(() => Float) paid: number;
  /** Los ajustes en negativo del rango, en positivo para leerlos. */
  @Field(() => Float) clawbacks: number;
  /** Lo que se le debe: pendiente más aprobado. */
  @Field(() => Float) owed: number;

  @Field(() => Int) entryCount: number;
  /** Cuántas ventas del rango le comisionaron. */
  @Field(() => Int) saleCount: number;
  /** Lo vendido y cobrado del rango, que es la base de la comisión. */
  @Field(() => Float) collectedBase: number;
  /** La comisión como porcentaje de esa base: dice si el plan es razonable. */
  @Field(() => Float, { nullable: true }) effectiveRate: number | null;

  /**
   * true si vendió en el rango y **no tiene plan vigente**.
   *
   * Es el aviso más útil de la pantalla: esa persona no está cobrando comisión y
   * nadie se enteraría hasta que reclame.
   */
  @Field(() => Boolean) sellsWithoutPlan: boolean;
  @Field(() => Int) unassignedSaleCount: number;
}

/** El encabezado de la pantalla de comisiones. */
@ObjectType()
export class CommissionOverview {
  @Field(() => Date) from: Date;
  @Field(() => Date) to: Date;

  @Field(() => Float) pending: number;
  @Field(() => Float) approved: number;
  @Field(() => Float) paid: number;
  @Field(() => Float) clawbacks: number;
  /** Lo que el negocio le debe al equipo ahora mismo. */
  @Field(() => Float) owed: number;

  @Field(() => Int) employeeCount: number;
  @Field(() => Int) planCount: number;

  /**
   * Ventas cobradas del rango que todavía no tienen comisión calculada.
   *
   * Mientras esto no sea cero, lo que la pantalla enseña está incompleto: hay
   * plata ganada que el vendedor no ve.
   */
  @Field(() => Int) unaccruedSaleCount: number;
  @Field(() => Float) unaccruedCollected: number;

  /** Personas que vendieron en el rango sin plan asignado. */
  @Field(() => Int) sellersWithoutPlan: number;

  @Field(() => [CommissionSummaryRow]) rows: CommissionSummaryRow[];
}

/** Un asiento de comisión. */
@ObjectType()
export class CommissionEntryRow {
  @Field(() => String) uuid: string;
  @Field(() => String) employeeUuid: string;
  @Field(() => String) employeeName: string;

  @Field(() => String, { nullable: true }) saleUuid: string | null;
  @Field(() => String, { nullable: true }) saleNumber: string | null;
  @Field(() => Date, { nullable: true }) saleDate: Date | null;
  @Field(() => Float, { nullable: true }) saleTotal: number | null;
  /** Qué porcentaje de esa venta estaba cobrado al calcular la comisión. */
  @Field(() => Float, { nullable: true }) collectedRatio: number | null;

  @Field(() => String, { nullable: true }) ruleType: string | null;
  @Field(() => String, { nullable: true }) planName: string | null;

  @Field(() => Float) baseAmount: number;
  @Field(() => Float, { nullable: true }) rate: number | null;
  /** Puede ser negativo: es un ajuste por devolución o cobro revertido. */
  @Field(() => Float) commissionAmount: number;
  @Field(() => Boolean) isClawback: boolean;
  /** true si es un bono por meta, que no viene de una venta. */
  @Field(() => Boolean) isBonus: boolean;

  @Field(() => String) status: string;
  @Field(() => Date) calculatedAt: Date;
  @Field(() => Date, { nullable: true }) paidAt: Date | null;
  @Field(() => Date, { nullable: true }) periodStart: Date | null;
  @Field(() => Date, { nullable: true }) periodEnd: Date | null;
  @Field(() => String, { nullable: true }) notes: string | null;
  @Field(() => String, { nullable: true }) reversalReason: string | null;

  @Field(() => String, { nullable: true }) settlementNumber: string | null;
  @Field(() => String, { nullable: true }) settlementUuid: string | null;

  /** `CANCEL` mientras no esté liquidado. Lo decide el servidor. */
  @Field(() => [String]) allowedActions: string[];
}

/** El listado de comisiones con sus totales. */
@ObjectType()
export class CommissionEntriesView {
  @Field(() => [CommissionEntryRow]) data: CommissionEntryRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;

  /** De todo el filtro, no de la página. */
  @Field(() => Float) filteredAmount: number;
  @Field(() => Float) filteredEarned: number;
  @Field(() => Float) filteredClawbacks: number;
}

/** Una regla de un plan, legible. */
@ObjectType()
export class CommissionRuleRow {
  @Field(() => String) uuid: string;
  @Field(() => String) ruleType: string;
  @Field(() => Float, { nullable: true }) percentage: number | null;
  @Field(() => Float, { nullable: true }) fixedAmount: number | null;
  @Field(() => Float, { nullable: true }) minimumAmount: number | null;
  @Field(() => Float, { nullable: true }) targetAmount: number | null;
  @Field(() => String, { nullable: true }) productName: string | null;
  @Field(() => String, { nullable: true }) productVariantUuid: string | null;
  @Field(() => String, { nullable: true }) categoryName: string | null;
  @Field(() => String, { nullable: true }) categoryUuid: string | null;
  @Field(() => Int) priority: number;
  @Field(() => Boolean) isActive: boolean;
  /** Cuántos asientos salieron de esta regla: dice si sirve de algo. */
  @Field(() => Int) entryCount: number;
  @Field(() => Float) accruedAmount: number;
}

/** Un plan con sus reglas y quién lo tiene. */
@ObjectType()
export class CommissionPlanRow {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => String, { nullable: true }) code: string | null;
  @Field(() => String, { nullable: true }) description: string | null;
  @Field(() => Boolean) isActive: boolean;
  @Field(() => Int) ruleCount: number;
  @Field(() => Int) employeeCount: number;
  @Field(() => Float) accruedAmount: number;
  @Field(() => [CommissionRuleRow]) rules: CommissionRuleRow[];
  @Field(() => [String]) employeeNames: string[];
}

/** Un plan asignado a alguien, con su vigencia. */
@ObjectType()
export class PlanAssignmentRow {
  @Field(() => String) employeeUuid: string;
  @Field(() => String) employeeName: string;
  @Field(() => String) planUuid: string;
  @Field(() => String) planName: string;
  @Field(() => Date) validFrom: Date;
  @Field(() => Date, { nullable: true }) validTo: Date | null;
  @Field(() => Boolean) isActive: boolean;
  /** true si está vigente hoy. */
  @Field(() => Boolean) isCurrent: boolean;
}

/** Una liquidación de comisiones. */
@ObjectType()
export class SettlementRow {
  @Field(() => String) uuid: string;
  @Field(() => String) settlementNumber: string;
  @Field(() => String) employeeUuid: string;
  @Field(() => String) employeeName: string;
  @Field(() => Date) periodStart: Date;
  @Field(() => Date) periodEnd: Date;
  @Field(() => Int) entryCount: number;
  @Field(() => Float) totalAmount: number;
  @Field(() => String) status: string;
  @Field(() => String, { nullable: true }) paymentMethodName: string | null;
  @Field(() => String, { nullable: true }) reference: string | null;
  @Field(() => String, { nullable: true }) notes: string | null;
  @Field(() => Date, { nullable: true }) paidAt: Date | null;
  @Field(() => String, { nullable: true }) createdByName: string | null;
  @Field(() => String, { nullable: true }) paidByName: string | null;
  /** El asiento contable del pago, si la tienda lleva libros. */
  @Field(() => String, { nullable: true }) journalEntryNumber: string | null;
  @Field(() => [String]) allowedActions: string[];
}

/** Lo que el barrido de devengo hizo con una persona. */
@ObjectType()
export class AccrualOutcomeRow {
  @Field(() => String) employeeUuid: string;
  @Field(() => String) employeeName: string;
  @Field(() => Int) created: number;
  @Field(() => Int) clawbacks: number;
  @Field(() => Int) unchanged: number;
  @Field(() => Float) amount: number;
}
