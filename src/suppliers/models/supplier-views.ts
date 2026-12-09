import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

import { FiscalRegime } from '../../utils/enums';

/**
 * Una fila del directorio de proveedores.
 *
 * Trae el saldo y lo vencido junto al nombre porque son la razón por la que
 * alguien abre esta pantalla: no "quiénes son mis proveedores", sino "a quién le
 * debo y desde cuándo".
 */
@ObjectType()
export class SupplierRow {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => String, { nullable: true }) supplierCode: string | null;
  @Field(() => String) type: string;
  @Field(() => String) status: string;
  @Field(() => String, { nullable: true }) taxId: string | null;
  /** Régimen del proveedor. Nulo = sin declarar. */
  @Field(() => FiscalRegime, { nullable: true })
  fiscalRegime: FiscalRegime | null;
  /** Código de retención IR por defecto. Nulo = el automático (22). */
  @Field(() => String, { nullable: true }) irWithholdingCode: string | null;
  /** Presenta constancia de no retención. */
  @Field(() => Boolean) isIrWithholdingExempt: boolean;
  @Field(() => String, { nullable: true }) phone: string | null;
  @Field(() => String, { nullable: true }) email: string | null;
  @Field(() => Int) paymentTermsDays: number;
  @Field(() => Float) creditLimit: number;

  /** Lo que se le debe hoy. Positivo es deuda nuestra. */
  @Field(() => Float) balance: number;
  /** La parte de esa deuda que ya pasó de su fecha. */
  @Field(() => Float) overdue: number;
  @Field(() => Int) openInvoiceCount: number;
  @Field(() => Int, { nullable: true }) worstDaysOverdue: number | null;

  @Field(() => Date, { nullable: true }) lastPurchaseDate: Date | null;
  @Field(() => Int) purchaseCount: number;
  /** Comprado en los últimos doce meses: con quién se mueve el dinero. */
  @Field(() => Float) purchasedLastYear: number;
  @Field(() => Int) productCount: number;

  /** A quién se llama. Sale del contacto marcado como principal. */
  @Field(() => String, { nullable: true }) primaryContact: string | null;
  @Field(() => String, { nullable: true }) primaryContactPhone: string | null;
}

/** El directorio con sus totales. */
@ObjectType()
export class SupplierDirectoryView {
  @Field(() => [SupplierRow]) data: SupplierRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;

  /**
   * Los totales son de **todo el filtro**, no de la página.
   *
   * "Debo 340 000" cambiando al pasar a la página dos no es un total, es un
   * subtotal disfrazado.
   */
  @Field(() => Float) totalOwed: number;
  @Field(() => Float) totalOverdue: number;
  @Field(() => Int) activeCount: number;
  @Field(() => Int) withDebtCount: number;
}

/** La ficha completa de un proveedor. */
@ObjectType()
export class SupplierProfile {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => String, { nullable: true }) businessName: string | null;
  @Field(() => String, { nullable: true }) firstname: string | null;
  @Field(() => String, { nullable: true }) lastname: string | null;
  @Field(() => String, { nullable: true }) supplierCode: string | null;
  @Field(() => String) type: string;
  @Field(() => String) status: string;
  @Field(() => String, { nullable: true }) taxId: string | null;
  /** Régimen del proveedor. Nulo = sin declarar. */
  @Field(() => FiscalRegime, { nullable: true })
  fiscalRegime: FiscalRegime | null;
  /** Código de retención IR por defecto. Nulo = el automático (22). */
  @Field(() => String, { nullable: true }) irWithholdingCode: string | null;
  /** Presenta constancia de no retención. */
  @Field(() => Boolean) isIrWithholdingExempt: boolean;
  @Field(() => String, { nullable: true }) identityDocument: string | null;
  @Field(() => String, { nullable: true }) email: string | null;
  @Field(() => String, { nullable: true }) phone: string | null;
  @Field(() => String, { nullable: true }) website: string | null;
  @Field(() => Int) paymentTermsDays: number;
  @Field(() => Float) creditLimit: number;
  @Field(() => String, { nullable: true }) notes: string | null;
  @Field(() => Date) createdAt: Date;

  @Field(() => Float) balance: number;
  @Field(() => Float) overdue: number;
  @Field(() => Int) openInvoiceCount: number;
  @Field(() => Int, { nullable: true }) worstDaysOverdue: number | null;
  /** Cuánto del límite queda. Negativo significa que ya se pasó. */
  @Field(() => Float) available: number;

  @Field(() => Int) purchaseCount: number;
  @Field(() => Float) purchasedTotal: number;
  @Field(() => Float) purchasedLastYear: number;
  @Field(() => Float) paidTotal: number;
  @Field(() => Float) returnedTotal: number;
  @Field(() => Date, { nullable: true }) firstPurchaseDate: Date | null;
  @Field(() => Date, { nullable: true }) lastPurchaseDate: Date | null;

  /**
   * Días que se tarda en pagarle, en promedio.
   *
   * Contra `paymentTermsDays` dice si la tienda cumple el plazo que le dieron —
   * que es la mitad de por qué un proveedor sube o baja el crédito.
   */
  @Field(() => Float, { nullable: true }) averageDaysToPay: number | null;

  @Field(() => Int) pendingOrderCount: number;
  @Field(() => Int) uninvoicedReceiptCount: number;
  @Field(() => Int) productCount: number;
  @Field(() => Int) contactCount: number;
  @Field(() => Int) addressCount: number;
}

/** Una persona de contacto. */
@ObjectType()
export class SupplierContactRow {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => String, { nullable: true }) position: string | null;
  @Field(() => String, { nullable: true }) email: string | null;
  @Field(() => String, { nullable: true }) phone: string | null;
  @Field(() => Boolean) isPrimary: boolean;
}

/** Una dirección. */
@ObjectType()
export class SupplierAddressRow {
  @Field(() => String) uuid: string;
  @Field(() => String, { nullable: true }) label: string | null;
  @Field(() => String, { nullable: true }) address: string | null;
  @Field(() => String, { nullable: true }) city: string | null;
  @Field(() => String, { nullable: true }) state: string | null;
  @Field(() => Boolean) isBilling: boolean;
  @Field(() => Boolean) isShipping: boolean;
}

/**
 * Un producto que este proveedor surte.
 *
 * Enseña el costo suyo junto al costo promedio nuestro y la existencia actual:
 * las tres cosas que se miran a la vez cuando hay que decidir si reponer con él.
 */
@ObjectType()
export class SupplierProductRow {
  @Field(() => String) variantUuid: string;
  @Field(() => String) productName: string;
  @Field(() => String, { nullable: true }) variantName: string | null;
  @Field(() => String, { nullable: true }) sku: string | null;
  @Field(() => String, { nullable: true }) supplierSku: string | null;
  @Field(() => Float, { nullable: true }) currentCost: number | null;
  @Field(() => Float, { nullable: true }) lastCost: number | null;
  /** El costo promedio de la tienda, para comparar contra el suyo. */
  @Field(() => Float, { nullable: true }) averageCost: number | null;
  @Field(() => Float, { nullable: true }) minimumOrderQuantity: number | null;
  @Field(() => Int, { nullable: true }) leadTimeDays: number | null;
  @Field(() => Boolean) isPreferred: boolean;
  @Field(() => Float) stock: number;
  /** Cuánto le costó la última vez que se le compró de verdad. */
  @Field(() => Float, { nullable: true }) lastPurchasedCost: number | null;
  @Field(() => Date, { nullable: true }) lastPurchasedAt: Date | null;
  /** Cuántos proveedores más surten este mismo producto. */
  @Field(() => Int) otherSuppliers: number;
}

@ObjectType()
export class SupplierProductsView {
  @Field(() => [SupplierProductRow]) data: SupplierProductRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}

/** Un renglón del estado de cuenta. */
@ObjectType()
export class SupplierStatementRow {
  @Field(() => String) uuid: string;
  @Field(() => Date) createdAt: Date;
  @Field(() => String) transactionType: string;
  /** Siempre positivo; el tipo dice si suma o resta. */
  @Field(() => Float) amount: number;
  /** Con signo: lo que el movimiento le hizo al saldo. */
  @Field(() => Float) signedAmount: number;
  @Field(() => Float) balanceAfter: number;
  @Field(() => String, { nullable: true }) reference: string | null;
  @Field(() => String, { nullable: true }) documentNumber: string | null;
  @Field(() => String, { nullable: true }) notes: string | null;
  @Field(() => String, { nullable: true }) createdByName: string | null;
}

/** El estado de cuenta del proveedor. */
@ObjectType()
export class SupplierStatementView {
  @Field(() => [SupplierStatementRow]) data: SupplierStatementRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;

  /**
   * El saldo con el que arranca el rango.
   *
   * Sin él, un estado de cuenta filtrado por mes enseña movimientos que no
   * cuadran con el saldo final y parece que faltan filas.
   */
  @Field(() => Float) openingBalance: number;
  @Field(() => Float) closingBalance: number;
  @Field(() => Float) chargedTotal: number;
  @Field(() => Float) paidTotal: number;
  @Field(() => Float) returnedTotal: number;
}
