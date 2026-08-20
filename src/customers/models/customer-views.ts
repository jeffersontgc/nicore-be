import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

/**
 * Una fila del directorio de clientes.
 *
 * Trae el saldo y el disponible junto al nombre porque es lo que se mira antes
 * de fiar: no "quién es", sino "cuánto debe y cuánto le queda".
 */
@ObjectType()
export class CustomerRow {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => String) type: string;
  @Field(() => String) status: string;
  @Field(() => String, { nullable: true }) identityDocument: string | null;
  @Field(() => String, { nullable: true }) taxId: string | null;
  @Field(() => String, { nullable: true }) phone: string | null;
  @Field(() => String, { nullable: true }) email: string | null;
  @Field(() => String, { nullable: true }) priceListName: string | null;

  @Field(() => Boolean) creditEnabled: boolean;
  @Field(() => Float) creditLimit: number;
  /** Lo que debe hoy. */
  @Field(() => Float) balance: number;
  /** Lo que le queda de crédito. Negativo significa que ya se pasó. */
  @Field(() => Float) available: number;
  /** La parte de la deuda que ya pasó de su fecha. */
  @Field(() => Float) overdue: number;
  @Field(() => Int, { nullable: true }) oldestDebtDays: number | null;

  @Field(() => Int) purchaseCount: number;
  @Field(() => Float) purchasedTotal: number;
  @Field(() => Float) purchasedLastYear: number;
  @Field(() => Date, { nullable: true }) lastPurchaseDate: Date | null;
  @Field(() => Date, { nullable: true }) lastPaymentDate: Date | null;
  @Field(() => Date) createdAt: Date;
}

/** El directorio con sus totales. */
@ObjectType()
export class CustomerDirectoryView {
  @Field(() => [CustomerRow]) data: CustomerRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;

  /**
   * Los totales son de **todo el filtro**, no de la página.
   *
   * "Me deben 12 400" cambiando al pasar a la página dos no es un total.
   */
  @Field(() => Float) totalOwed: number;
  @Field(() => Float) totalOverdue: number;
  @Field(() => Int) activeCount: number;
  @Field(() => Int) withCreditCount: number;
  @Field(() => Int) withDebtCount: number;
}

/** La ficha completa de un cliente. */
@ObjectType()
export class CustomerProfile {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => String, { nullable: true }) firstname: string | null;
  @Field(() => String, { nullable: true }) lastname: string | null;
  @Field(() => String, { nullable: true }) businessName: string | null;
  @Field(() => String) type: string;
  @Field(() => String) status: string;
  @Field(() => String, { nullable: true }) identityDocument: string | null;
  @Field(() => String, { nullable: true }) taxId: string | null;
  @Field(() => String, { nullable: true }) email: string | null;
  @Field(() => String, { nullable: true }) phone: string | null;
  @Field(() => String, { nullable: true }) priceListUuid: string | null;
  @Field(() => String, { nullable: true }) priceListName: string | null;
  @Field(() => String, { nullable: true }) notes: string | null;
  @Field(() => Date) createdAt: Date;

  @Field(() => Boolean) creditEnabled: boolean;
  /** true si la cuenta ya existe. Sin cuenta, el límite es una propuesta. */
  @Field(() => Boolean) hasCreditAccount: boolean;
  @Field(() => Float) creditLimit: number;
  @Field(() => Float) balance: number;
  @Field(() => Float) available: number;
  @Field(() => Float) overdue: number;
  @Field(() => Int) openChargeCount: number;
  @Field(() => Int, { nullable: true }) oldestDebtDays: number | null;
  @Field(() => Date, { nullable: true }) nextDueDate: Date | null;

  /**
   * Días que tarda en pagar, en promedio.
   *
   * Es lo que decide si conviene subirle el límite, y lo único que distingue al
   * que debe mucho y paga puntual del que debe poco y no aparece.
   */
  @Field(() => Float, { nullable: true }) averageDaysToPay: number | null;

  @Field(() => Int) purchaseCount: number;
  @Field(() => Float) purchasedTotal: number;
  @Field(() => Float) purchasedLastYear: number;
  @Field(() => Float) averageTicket: number;
  @Field(() => Date, { nullable: true }) firstPurchaseDate: Date | null;
  @Field(() => Date, { nullable: true }) lastPurchaseDate: Date | null;
  @Field(() => Date, { nullable: true }) lastPaymentDate: Date | null;
  @Field(() => Int) addressCount: number;

  /**
   * Si la tienda tiene el fiado encendido.
   *
   * Sin esto, la pantalla ofrecería activar el crédito de un cliente en una
   * tienda que no fía, y el interruptor no haría nada.
   */
  @Field(() => Boolean) storeAllowsCredit: boolean;
  /** El límite que la tienda propone al abrir una cuenta nueva. */
  @Field(() => Float) storeDefaultCreditLimit: number;
}

/** Un renglón del estado de cuenta del fiado. */
@ObjectType()
export class CustomerStatementRow {
  @Field(() => String) uuid: string;
  @Field(() => Date) createdAt: Date;
  @Field(() => String) transactionType: string;
  /** Siempre positivo; el tipo dice si suma o resta. */
  @Field(() => Float) amount: number;
  /** Con signo: lo que el movimiento le hizo al saldo. */
  @Field(() => Float) signedAmount: number;
  @Field(() => Float) balanceAfter: number;
  @Field(() => String, { nullable: true }) reference: string | null;
  @Field(() => String, { nullable: true }) notes: string | null;
  @Field(() => String, { nullable: true }) saleNumber: string | null;
  @Field(() => String, { nullable: true }) branchName: string | null;
  @Field(() => String, { nullable: true }) createdByName: string | null;
  @Field(() => Date, { nullable: true }) dueDate: Date | null;
  /** Días de atraso del cargo. Negativo es lo que falta para vencer. */
  @Field(() => Int, { nullable: true }) daysOverdue: number | null;
}

/** El estado de cuenta del cliente. */
@ObjectType()
export class CustomerStatementView {
  @Field(() => [CustomerStatementRow]) data: CustomerStatementRow[];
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
}

/** Una compra del cliente. */
@ObjectType()
export class CustomerSaleRow {
  @Field(() => String) uuid: string;
  @Field(() => String) saleNumber: string;
  @Field(() => String) status: string;
  @Field(() => Date) soldAt: Date;
  @Field(() => String, { nullable: true }) branchName: string | null;
  @Field(() => String, { nullable: true }) sellerName: string | null;
  @Field(() => Int) itemCount: number;
  @Field(() => Float) total: number;
  @Field(() => Float) paidTotal: number;
  /** Lo que se le fió de esa venta. */
  @Field(() => Float) creditAmount: number;
}

@ObjectType()
export class CustomerSalesView {
  @Field(() => [CustomerSaleRow]) data: CustomerSaleRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
  /** Suma de todo el filtro, no de la página. */
  @Field(() => Float) filteredTotal: number;
  @Field(() => Float) filteredCredit: number;
}

/** Un deudor en la pantalla de cobranza. */
@ObjectType()
export class DebtorRow {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => String, { nullable: true }) identityDocument: string | null;
  @Field(() => String, { nullable: true }) phone: string | null;
  @Field(() => Float) balance: number;
  @Field(() => Float) creditLimit: number;
  @Field(() => Float) available: number;
  @Field(() => Float) overdue: number;
  @Field(() => Int) openChargeCount: number;
  /** Antigüedad de la deuda más vieja sin saldar. */
  @Field(() => Int, { nullable: true }) oldestDebtDays: number | null;
  @Field(() => Date, { nullable: true }) nextDueDate: Date | null;
  @Field(() => Date, { nullable: true }) lastPaymentDate: Date | null;
  /** Dónde fió. Con varias sucursales, dice a quién le toca cobrar. */
  @Field(() => String, { nullable: true }) branchNames: string | null;
}

/** Un tramo de antigüedad de la cartera. */
@ObjectType()
export class AgingBucket {
  @Field(() => String) label: string;
  @Field(() => Float) amount: number;
  @Field(() => Int) customerCount: number;
}

/** La cartera por cobrar. */
@ObjectType()
export class DebtorsView {
  @Field(() => [DebtorRow]) data: DebtorRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;

  @Field(() => Float) totalOwed: number;
  @Field(() => Float) totalOverdue: number;
  @Field(() => Int) debtorCount: number;
  /** Cobrado en los últimos treinta días: si la cobranza avanza o no. */
  @Field(() => Float) collectedLast30Days: number;
  /**
   * La cartera repartida por antigüedad.
   *
   * Se calcula sobre **la fecha del cargo**, no sobre la de vencimiento: en el
   * fiado de barrio la fecha de pago es opcional, y con solo los vencidos la
   * mayoría de la cartera quedaría fuera del reparto.
   */
  @Field(() => [AgingBucket]) aging: AgingBucket[];
}
