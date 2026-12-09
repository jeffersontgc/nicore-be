import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

import { IrWithholdingSummary } from '../../ir-withholdings/models/ir-withholding';
import {
  PurchaseOrderStatus,
  PurchaseReceiptStatus,
  PurchaseReturnStatus,
  PurchaseStatus,
  VatCreditStatus,
} from '../../utils/enums';

/** Un pedido, tal como se lista. */
@ObjectType()
export class PurchaseOrderRow {
  @Field(() => String) uuid: string;
  @Field(() => String) orderNumber: string;
  @Field(() => PurchaseOrderStatus) status: PurchaseOrderStatus;
  @Field(() => String) supplierUuid: string;
  @Field(() => String) supplierName: string;
  @Field(() => String) branchName: string;
  @Field(() => String, { nullable: true }) supplierReference: string | null;
  @Field(() => Date) orderDate: Date;
  @Field(() => Date, { nullable: true }) expectedDate: Date | null;
  @Field(() => Int) lineCount: number;
  @Field(() => Float) orderedTotal: number;
  @Field(() => Float) receivedTotal: number;
  @Field(() => Float) total: number;
  @Field(() => String, { nullable: true }) notes: string | null;
  @Field(() => Date) createdAt: Date;
}

@ObjectType()
export class PurchaseOrdersView {
  @Field(() => [PurchaseOrderRow]) data: PurchaseOrderRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}

/** Una recepción, tal como se lista. */
@ObjectType()
export class PurchaseReceiptRow {
  @Field(() => String) uuid: string;
  @Field(() => String) receiptNumber: string;
  @Field(() => PurchaseReceiptStatus) status: PurchaseReceiptStatus;
  @Field(() => String) supplierUuid: string;
  @Field(() => String) supplierName: string;
  @Field(() => String) branchName: string;
  @Field(() => String, { nullable: true }) orderNumber: string | null;
  @Field(() => String, { nullable: true }) deliveryReference: string | null;
  @Field(() => String, { nullable: true }) userName: string | null;
  @Field(() => Int) lineCount: number;
  @Field(() => Float) receivedQuantity: number;
  /** Lo que costó lo que entró. No es una deuda: la deuda la crea la factura. */
  @Field(() => Float) costTotal: number;
  /** `true` si ya se facturó. Lo que no, es lo que hay que reclamar. */
  @Field(() => Boolean) isInvoiced: boolean;
  @Field(() => Date, { nullable: true }) receivedAt: Date | null;
  @Field(() => Date) createdAt: Date;
}

@ObjectType()
export class PurchaseReceiptsView {
  @Field(() => [PurchaseReceiptRow]) data: PurchaseReceiptRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}

/** Una factura de compra, tal como se lista. */
@ObjectType()
export class PurchaseInvoiceRow {
  @Field(() => String) uuid: string;
  @Field(() => String) purchaseNumber: string;
  @Field(() => String, { nullable: true }) supplierInvoiceNumber: string | null;
  @Field(() => PurchaseStatus) status: PurchaseStatus;
  @Field(() => String) supplierUuid: string;
  @Field(() => String) supplierName: string;
  @Field(() => String) branchName: string;
  @Field(() => Date) purchaseDate: Date;
  /** Fecha de emisión del papel; si no se guardó, la de registro. */
  @Field(() => Date) supplierInvoiceDate: Date;
  /** RUC del proveedor al registrar la compra. Nulo en datos viejos. */
  @Field(() => String, { nullable: true }) supplierTaxId: string | null;
  @Field(() => Date, { nullable: true }) dueDate: Date | null;
  /**
   * Días de atraso. Negativo si todavía no vence.
   *
   * Va calculado en el servidor y no en la pantalla porque depende de la fecha
   * del servidor: con el reloj del cliente mal puesto, una factura vencida se
   * vería al día.
   */
  @Field(() => Int, { nullable: true }) daysOverdue: number | null;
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
  @Field(() => Float) pending: number;
  @Field(() => Date) createdAt: Date;
}

@ObjectType()
export class PurchaseInvoicesView {
  @Field(() => [PurchaseInvoiceRow]) data: PurchaseInvoiceRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;

  /** Lo que se debe en total con estos filtros, no solo en la página. */
  @Field(() => Float) pendingTotal: number;
  /** Lo que ya está vencido. Es la cifra que decide a quién se le paga hoy. */
  @Field(() => Float) overdueTotal: number;
}

/** Una devolución al proveedor, tal como se lista. */
@ObjectType()
export class PurchaseReturnRow {
  @Field(() => String) uuid: string;
  @Field(() => String) returnNumber: string;
  @Field(() => PurchaseReturnStatus) status: PurchaseReturnStatus;
  @Field(() => String) supplierName: string;
  @Field(() => String) branchName: string;
  @Field(() => String, { nullable: true }) purchaseNumber: string | null;
  @Field(() => String, { nullable: true }) reason: string | null;
  @Field(() => Int) lineCount: number;
  @Field(() => Float) subtotal: number;
  @Field(() => Float) taxTotal: number;
  @Field(() => Float) total: number;
  @Field(() => Date) createdAt: Date;
}

@ObjectType()
export class PurchaseReturnsView {
  @Field(() => [PurchaseReturnRow]) data: PurchaseReturnRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}

/**
 * Una línea de cualquier documento de compra, ya resuelta para pintarla.
 *
 * Un solo tipo para los cuatro documentos porque la tabla es la misma pregunta
 * con otros nombres: qué producto, cuánto, a cómo y cuánto de eso ya llegó.
 */
@ObjectType()
export class PurchaseLineRow {
  @Field(() => String) variantUuid: string;
  @Field(() => String) productName: string;
  @Field(() => String, { nullable: true }) sku: string | null;
  @Field(() => String) unit: string;
  @Field(() => Float) quantity: number;
  /** En un pedido, lo que ya llegó. En el resto va en cero. */
  @Field(() => Float) receivedQuantity: number;
  @Field(() => Float) unitCost: number;
  @Field(() => Float) discountAmount: number;
  @Field(() => Float) taxAmount: number;
  @Field(() => Float) total: number;
  @Field(() => String, { nullable: true }) batchNumber: string | null;
  @Field(() => Date, { nullable: true }) expirationDate: Date | null;
  @Field(() => String, { nullable: true }) notes: string | null;
}

/** Un pago aplicado a una factura de compra. */
@ObjectType()
export class PurchasePaymentRow {
  @Field(() => String) uuid: string;
  @Field(() => Float) amount: number;
  @Field(() => String, { nullable: true }) methodName: string | null;
  @Field(() => String, { nullable: true }) reference: string | null;
  @Field(() => String, { nullable: true }) userName: string | null;
  /** `true` si salió de la gaveta. Es lo que explica un arqueo corto. */
  @Field(() => Boolean) fromCashDrawer: boolean;
  @Field(() => Date, { nullable: true }) paidAt: Date | null;
}

/** Lo que hay que pagar, agrupado por proveedor. */
@ObjectType()
export class PayableRow {
  @Field(() => String) supplierUuid: string;
  @Field(() => String) supplierName: string;
  @Field(() => Int) invoiceCount: number;
  @Field(() => Float) pending: number;
  @Field(() => Float) overdue: number;
  /** El vencimiento más próximo sin pagar. Es por dónde empieza la semana. */
  @Field(() => Date, { nullable: true }) nextDueDate: Date | null;
  @Field(() => Int, { nullable: true }) worstDaysOverdue: number | null;
}

/** Impuestos activos que lleva una variante, para precargar la factura. */
@ObjectType()
export class VariantTaxDefault {
  @Field(() => String) variantUuid: string;
  /** Vacío si la variante no tiene impuestos. */
  @Field(() => [String]) taxUuids: string[];
}
