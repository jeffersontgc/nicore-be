import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

import { IrWithholdingSummary } from '../../ir-withholdings/models/ir-withholding';
import { VatCreditStatus } from '../../utils/enums';

/**
 * Una fila de la lista de gastos.
 *
 * Trae **en qué se gastó y cuánto falta pagar** junto al número, que son las
 * dos cosas que se miran al revisar la lista. Las categorías vienen resumidas
 * en una cadena: un gasto con tres líneas se lee de un vistazo sin abrirlo.
 */
@ObjectType()
export class ExpenseRow {
  @Field(() => String) uuid: string;
  @Field(() => String) expenseNumber: string;
  @Field(() => String) status: string;
  @Field(() => Date) expenseDate: Date;
  @Field(() => Date, { nullable: true }) dueDate: Date | null;

  @Field(() => String, { nullable: true }) branchName: string | null;
  @Field(() => String, { nullable: true }) supplierUuid: string | null;
  @Field(() => String, { nullable: true }) supplierName: string | null;
  @Field(() => String, { nullable: true }) employeeName: string | null;
  @Field(() => String, { nullable: true }) vendorReference: string | null;
  /** Fecha de emisión del papel; si no se guardó, la del gasto. */
  @Field(() => Date) vendorDocumentDate: Date;
  /** RUC del emisor (tecleado o copiado de la ficha). */
  @Field(() => String, { nullable: true }) vendorTaxId: string | null;
  @Field(() => String, { nullable: true }) vendorName: string | null;
  @Field(() => String, { nullable: true }) description: string | null;

  /** Las categorías del gasto, ya resumidas. */
  @Field(() => String, { nullable: true }) categories: string | null;
  @Field(() => Int) lineCount: number;

  @Field(() => Float) subtotal: number;
  @Field(() => Float) taxTotal: number;
  /** Ajuste de redondeo del IVA incluido en `taxTotal`. */
  @Field(() => Float) taxAdjustment: number;
  /** Si el IVA es crédito fiscal y, si no, por qué. */
  @Field(() => VatCreditStatus) vatCreditStatus: VatCreditStatus;
  @Field(() => Float) total: number;
  @Field(() => Float) paidTotal: number;
  /** Retención IR activa; 0 si no hay. */
  @Field(() => Float) withheldAmount: number;
  /** La retención activa, o nulo si no hay. */
  @Field(() => IrWithholdingSummary, { nullable: true })
  irWithholding: IrWithholdingSummary | null;
  /** Lo que falta pagar: `total − paidTotal − withheldAmount`. */
  @Field(() => Float) outstanding: number;

  /**
   * Días de atraso sobre la fecha de pago. Negativo es lo que falta.
   *
   * Lo calcula el servidor: con el reloj del cliente mal puesto, un gasto
   * vencido se vería al día, que es el error que nadie detecta.
   */
  @Field(() => Int, { nullable: true }) daysOverdue: number | null;

  @Field(() => String, { nullable: true }) createdByName: string | null;
  @Field(() => String, { nullable: true }) approvedByName: string | null;
  @Field(() => Date, { nullable: true }) approvedAt: Date | null;
  @Field(() => Date) createdAt: Date;

  /** Con qué se ha pagado. Vacío si todavía no se pagó nada. */
  @Field(() => String, { nullable: true }) paymentMethods: string | null;
  /** true si no hay número de recibo. Es lo que un contador pide primero. */
  @Field(() => Boolean) withoutReceipt: boolean;
}

/** La lista con sus totales. */
@ObjectType()
export class ExpensesView {
  @Field(() => [ExpenseRow]) data: ExpenseRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;

  /**
   * Los totales son de **todo el filtro**, no de la página.
   *
   * "Gasté 42 000 en agosto" cambiando al pasar a la página dos no es un total.
   */
  @Field(() => Float) filteredTotal: number;
  @Field(() => Float) filteredPaid: number;
  @Field(() => Float) filteredOutstanding: number;
  @Field(() => Float) filteredOverdue: number;
  @Field(() => Int) pendingApprovalCount: number;
}

/** Una línea del gasto. */
@ObjectType()
export class ExpenseLineRow {
  @Field(() => String) categoryUuid: string;
  @Field(() => String) categoryName: string;
  @Field(() => String, { nullable: true }) description: string | null;
  @Field(() => Float) quantity: number;
  @Field(() => Float) unitAmount: number;
  @Field(() => Float) taxAmount: number;
  /** Impuestos del catálogo de la línea. Vacío si no lleva. */
  @Field(() => [String]) taxUuids: string[];
  @Field(() => Float) subtotal: number;
  @Field(() => Float) total: number;
}

/** Un pago del gasto. */
@ObjectType()
export class ExpensePaymentRow {
  @Field(() => String) uuid: string;
  @Field(() => Date, { nullable: true }) paidAt: Date | null;
  @Field(() => Float) amount: number;
  @Field(() => String, { nullable: true }) methodName: string | null;
  @Field(() => String, { nullable: true }) reference: string | null;
  @Field(() => String) status: string;
  @Field(() => String, { nullable: true }) createdByName: string | null;
  /** true si salió de la gaveta: ese pago descuadra el arqueo si falta. */
  @Field(() => Boolean) fromCashRegister: boolean;
}

/** La ficha completa de un gasto. */
@ObjectType()
export class ExpenseDetail {
  @Field(() => ExpenseRow) expense: ExpenseRow;
  @Field(() => [ExpenseLineRow]) lines: ExpenseLineRow[];
  @Field(() => [ExpensePaymentRow]) payments: ExpensePaymentRow[];
  /**
   * Qué se puede hacer con él ahora mismo. Lo decide el servidor.
   *
   * Con la regla duplicada en la pantalla, un día ofrece un botón que la
   * mutación rechaza.
   */
  @Field(() => [String]) allowedActions: string[];
}

/** Un tramo del reparto del gasto. */
@ObjectType()
export class ExpenseGroupRow {
  /** El uuid de lo agrupado, cuando lo tiene. El mes no lo tiene. */
  @Field(() => String, { nullable: true }) uuid: string | null;
  @Field(() => String) label: string;
  @Field(() => Int) count: number;
  @Field(() => Float) total: number;
  @Field(() => Float) outstanding: number;
  /** Qué parte del gasto del rango representa. */
  @Field(() => Float) share: number;
}

/** Una categoría de gasto, con lo que se lleva. */
@ObjectType()
export class ExpenseCategoryRow {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => String, { nullable: true }) code: string | null;
  @Field(() => String, { nullable: true }) description: string | null;
  @Field(() => Boolean) isActive: boolean;
  @Field(() => Int) expenseCount: number;
  @Field(() => Float) total: number;
  /** Gastado en los últimos doce meses. */
  @Field(() => Float) lastYear: number;
  @Field(() => Date, { nullable: true }) lastUsedAt: Date | null;
}

/** El resumen del gasto. */
@ObjectType()
export class ExpenseSummary {
  @Field(() => Float) total: number;
  @Field(() => Float) paid: number;
  @Field(() => Float) outstanding: number;
  @Field(() => Float) overdue: number;
  @Field(() => Int) count: number;
  @Field(() => Int) pendingApprovalCount: number;
  @Field(() => Float) pendingApprovalTotal: number;
  /** Lo que se le debe a los empleados por lo que pusieron de su bolsillo. */
  @Field(() => Float) reimbursementsOwed: number;
  /** Gastos sin comprobante en el rango. */
  @Field(() => Int) withoutReceiptCount: number;
  @Field(() => Float) averageAmount: number;

  /**
   * El mismo rango del periodo anterior, para comparar.
   *
   * Un total suelto no dice nada: "42 000 en agosto" solo significa algo al
   * lado de lo de julio. El rango anterior tiene la misma longitud y termina
   * justo antes del que se pidió.
   */
  @Field(() => Float) previousTotal: number;
  /** Cuánto cambió, en porcentaje. `null` si antes no había nada con qué comparar. */
  @Field(() => Float, { nullable: true }) change: number | null;

  /** Cuánto salió de la gaveta: es lo que ataja el arqueo. */
  @Field(() => Float) paidFromCashRegister: number;

  @Field(() => [ExpenseGroupRow]) groups: ExpenseGroupRow[];
}
