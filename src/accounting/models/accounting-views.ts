import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

/**
 * El estado de la contabilidad de la tienda.
 *
 * Es lo primero que la pantalla necesita saber, y contesta cuatro preguntas en
 * una sola consulta: si está activada, en qué período estamos, si el libro está
 * al día con la operación, y si el balance cuadra. Las cuatro juntas porque
 * ninguna sirve sola: un balance cuadrado con doscientas ventas sin contabilizar
 * cuadra por casualidad.
 */
@ObjectType()
export class AccountingOverview {
  /** false si la tienda nunca activó la contabilidad. */
  @Field(() => Boolean) isActive: boolean;
  @Field(() => Int) accountCount: number;

  @Field(() => String, { nullable: true }) periodUuid: string | null;
  @Field(() => String, { nullable: true }) periodName: string | null;
  @Field(() => String, { nullable: true }) periodStatus: string | null;
  @Field(() => Date, { nullable: true }) periodStart: Date | null;
  @Field(() => Date, { nullable: true }) periodEnd: Date | null;

  /**
   * Cuántas operaciones hay sin contabilizar.
   *
   * Es el número que decide si la pantalla enseña un aviso: mientras haya
   * pendientes, ningún estado financiero está completo, y presentarlo sin
   * decirlo sería enseñar una utilidad falsa.
   */
  @Field(() => Int) pendingCount: number;
  @Field(() => Float) pendingAmount: number;

  /** Asientos en borrador: alguien empezó a contabilizar y no terminó. */
  @Field(() => Int) draftCount: number;

  @Field(() => Float) totalDebit: number;
  @Field(() => Float) totalCredit: number;
  /** La diferencia entre cargos y abonos. Cero es lo único aceptable. */
  @Field(() => Float) outOfBalance: number;

  /** Lo que quedó en la cuenta de paso, esperando reclasificación. */
  @Field(() => Float) unclassifiedAmount: number;
  @Field(() => Int) unclassifiedCount: number;

  /** Las cifras del período en curso. */
  @Field(() => Float) revenue: number;
  @Field(() => Float) costOfGoods: number;
  @Field(() => Float) expenses: number;
  @Field(() => Float) result: number;

  @Field(() => Float) cashBalance: number;
  @Field(() => Float) bankBalance: number;
  @Field(() => Float) receivable: number;
  @Field(() => Float) payable: number;
  @Field(() => Float) inventory: number;
  /** Lo que se le debe al fisco menos lo acreditable. */
  @Field(() => Float) taxDue: number;
}

/** Una operación que espera asiento. */
@ObjectType()
export class PendingSourceRow {
  @Field(() => String) sourceType: string;
  @Field(() => String) label: string;
  @Field(() => Int) count: number;
  @Field(() => Float) amount: number;
  @Field(() => Date, { nullable: true }) oldestDate: Date | null;
  @Field(() => Date, { nullable: true }) newestDate: Date | null;
}

/** Una línea de asiento, plana. */
@ObjectType()
export class JournalLineRow {
  @Field(() => Int) lineNumber: number;
  @Field(() => String) accountUuid: string;
  @Field(() => String) accountCode: string;
  @Field(() => String) accountName: string;
  @Field(() => String, { nullable: true }) description: string | null;
  @Field(() => Float) debit: number;
  @Field(() => Float) credit: number;
  @Field(() => String, { nullable: true }) reference: string | null;
  /** Con quién: cliente, proveedor o empleado, si la línea lo dice. */
  @Field(() => String, { nullable: true }) partyName: string | null;
  @Field(() => String, { nullable: true }) partyKind: string | null;
}

/** Un asiento en el libro diario. */
@ObjectType()
export class JournalEntryRow {
  @Field(() => String) uuid: string;
  @Field(() => String) entryNumber: string;
  @Field(() => Date) entryDate: Date;
  @Field(() => String, { nullable: true }) description: string | null;
  @Field(() => String) status: string;
  @Field(() => String) journalCode: string;
  @Field(() => String) journalName: string;
  @Field(() => String, { nullable: true }) periodName: string | null;
  @Field(() => String, { nullable: true }) periodStatus: string | null;

  /** El total del asiento: los cargos, que igualan a los abonos. */
  @Field(() => Float) amount: number;
  @Field(() => Int) lineCount: number;

  /** De qué documento salió, y si se puede ir hasta él. */
  @Field(() => String, { nullable: true }) sourceType: string | null;
  @Field(() => String, { nullable: true }) sourceId: string | null;
  @Field(() => Boolean) isManual: boolean;

  @Field(() => String, { nullable: true }) createdByName: string | null;
  @Field(() => String, { nullable: true }) postedByName: string | null;
  @Field(() => Date) createdAt: Date;
  @Field(() => Date, { nullable: true }) postedAt: Date | null;

  /** El asiento que lo revirtió, o el que este revierte. */
  @Field(() => String, { nullable: true }) reversalNumber: string | null;

  /**
   * Qué se puede hacer con él, decidido en el servidor.
   *
   * `EDIT`, `POST`, `VOID`, `REVERSE`. Con la regla duplicada en el navegador,
   * un día la pantalla ofrece "anular" en un asiento ya contabilizado y el
   * servidor lo rechaza.
   */
  @Field(() => [String]) allowedActions: string[];

  /** Las líneas. Solo vienen en la ficha, no en el listado. */
  @Field(() => [JournalLineRow], { nullable: true })
  lines: JournalLineRow[] | null;
}

/** El libro diario con sus totales. */
@ObjectType()
export class JournalView {
  @Field(() => [JournalEntryRow]) data: JournalEntryRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;

  /** De todo el filtro, no de la página. */
  @Field(() => Float) filteredDebit: number;
  @Field(() => Float) filteredCredit: number;
  @Field(() => Int) draftCount: number;
}

/**
 * Un movimiento del mayor, con el saldo que deja.
 *
 * Se llama `GeneralLedgerRow` y no `LedgerRow` porque el libro de inventario ya
 * usa ese nombre, y los nombres de tipo de GraphQL son únicos en todo el
 * esquema —el arranque falla, no se resuelve por módulo—.
 */
@ObjectType()
export class GeneralLedgerRow {
  @Field(() => String) entryUuid: string;
  @Field(() => String) entryNumber: string;
  @Field(() => Date) entryDate: Date;
  @Field(() => String, { nullable: true }) description: string | null;
  @Field(() => String) journalCode: string;
  @Field(() => String) status: string;
  @Field(() => Float) debit: number;
  @Field(() => Float) credit: number;
  /** El saldo acumulado hasta esta línea, con el signo natural de la cuenta. */
  @Field(() => Float) runningBalance: number;
  @Field(() => String, { nullable: true }) reference: string | null;
  @Field(() => String, { nullable: true }) partyName: string | null;
}

/** El mayor de una cuenta. */
@ObjectType()
export class LedgerView {
  @Field(() => String) accountUuid: string;
  @Field(() => String) accountCode: string;
  @Field(() => String) accountName: string;
  @Field(() => String) accountType: string;
  @Field(() => String) normalBalance: string;

  /** El saldo con el que arranca el rango. */
  @Field(() => Float) openingBalance: number;
  @Field(() => Float) totalDebit: number;
  @Field(() => Float) totalCredit: number;
  @Field(() => Float) closingBalance: number;

  @Field(() => [GeneralLedgerRow]) data: GeneralLedgerRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}

/** Una fila del balance de comprobación. */
@ObjectType()
export class TrialBalanceRow {
  @Field(() => String) accountUuid: string;
  @Field(() => String) accountCode: string;
  @Field(() => String) accountName: string;
  @Field(() => String) accountType: string;
  @Field(() => String) normalBalance: string;
  @Field(() => Int) depth: number;
  @Field(() => Boolean) isControl: boolean;

  @Field(() => Float) openingBalance: number;
  @Field(() => Float) debit: number;
  @Field(() => Float) credit: number;
  /** El saldo final, con el signo natural de la cuenta. */
  @Field(() => Float) balance: number;
}

/**
 * El balance de comprobación.
 *
 * La única pregunta que contesta —y la razón por la que existe— es si la suma
 * de cargos iguala la de abonos. `isBalanced` es la respuesta; el resto es el
 * detalle para encontrar dónde se rompió.
 */
@ObjectType()
export class TrialBalance {
  @Field(() => [TrialBalanceRow]) rows: TrialBalanceRow[];

  /** La suma de los **movimientos** del rango. Es la primera comprobación. */
  @Field(() => Float) totalDebit: number;
  @Field(() => Float) totalCredit: number;
  @Field(() => Float) difference: number;

  /**
   * La suma de los **saldos** finales, repartidos por el lado en el que
   * quedaron.
   *
   * Es la segunda comprobación, y es distinta de la primera: los movimientos
   * pueden cuadrar y los saldos no si el saldo de apertura venía torcido. Una
   * balanza de comprobación de verdad enseña las dos parejas de columnas, y las
   * dos tienen que sumar igual.
   */
  @Field(() => Float) totalDebitBalance: number;
  @Field(() => Float) totalCreditBalance: number;
  @Field(() => Float) balanceDifference: number;

  /** true solo si cuadran **las dos** parejas. */
  @Field(() => Boolean) isBalanced: boolean;
  @Field(() => Int) accountCount: number;
}

/** Una línea del estado de resultados o del balance general. */
@ObjectType()
export class StatementLine {
  @Field(() => String, { nullable: true }) accountUuid: string | null;
  @Field(() => String, { nullable: true }) accountCode: string | null;
  @Field(() => String) label: string;
  @Field(() => Float) amount: number;
  /** El mismo largo de rango justo anterior, para comparar. */
  @Field(() => Float, { nullable: true }) previousAmount: number | null;
  @Field(() => Float, { nullable: true }) change: number | null;
  /** Qué porcentaje de las ventas se lleva esta línea. */
  @Field(() => Float, { nullable: true }) shareOfRevenue: number | null;
  /** true si es un total y no una cuenta: se pinta distinto. */
  @Field(() => Boolean) isTotal: boolean;
}

/**
 * El estado de resultados.
 *
 * Cinco cifras en el orden en el que se leen: lo que entró, lo que costó la
 * mercadería, lo que quedó de margen, lo que costó tener la tienda abierta y lo
 * que sobró. `grossMargin` va aparte porque es la cifra que decide precios, y
 * hundirla dentro de una lista de cuentas la esconde.
 */
@ObjectType()
export class IncomeStatement {
  @Field(() => Date) from: Date;
  @Field(() => Date) to: Date;

  @Field(() => Float) revenue: number;
  @Field(() => Float) returns: number;
  @Field(() => Float) netRevenue: number;
  @Field(() => Float) costOfGoods: number;
  @Field(() => Float) grossProfit: number;
  /** El margen bruto en porcentaje de la venta neta. */
  @Field(() => Float, { nullable: true }) grossMargin: number | null;
  @Field(() => Float) operatingExpenses: number;
  @Field(() => Float) otherIncome: number;
  @Field(() => Float) netResult: number;
  @Field(() => Float, { nullable: true }) netMargin: number | null;

  @Field(() => Float, { nullable: true }) previousNetResult: number | null;
  @Field(() => Float, { nullable: true }) resultChange: number | null;

  @Field(() => [StatementLine]) revenueLines: StatementLine[];
  @Field(() => [StatementLine]) costLines: StatementLine[];
  @Field(() => [StatementLine]) expenseLines: StatementLine[];

  /** true si hay operaciones sin contabilizar en el rango. */
  @Field(() => Boolean) hasPending: boolean;
  @Field(() => Int) pendingCount: number;
}

/**
 * El balance general.
 *
 * `isBalanced` comprueba la ecuación contable —activo = pasivo + patrimonio—
 * incluyendo el resultado del período, que es el sitio donde suele romperse:
 * un balance que no cuadra casi siempre es un resultado que no se llevó al
 * patrimonio.
 */
@ObjectType()
export class BalanceSheet {
  @Field(() => Date) asOf: Date;

  @Field(() => Float) assets: number;
  @Field(() => Float) liabilities: number;
  @Field(() => Float) equity: number;
  /** El resultado del período todavía no cerrado. Suma al patrimonio. */
  @Field(() => Float) periodResult: number;
  @Field(() => Float) difference: number;
  @Field(() => Boolean) isBalanced: boolean;

  @Field(() => [StatementLine]) assetLines: StatementLine[];
  @Field(() => [StatementLine]) liabilityLines: StatementLine[];
  @Field(() => [StatementLine]) equityLines: StatementLine[];

  @Field(() => Boolean) hasPending: boolean;
  @Field(() => Int) pendingCount: number;
}

/** Una cuenta del plan, con su saldo. */
@ObjectType()
export class AccountRow {
  @Field(() => String) uuid: string;
  @Field(() => String) code: string;
  @Field(() => String) name: string;
  @Field(() => String) accountType: string;
  @Field(() => String) normalBalance: string;
  @Field(() => String, { nullable: true }) description: string | null;
  @Field(() => String, { nullable: true }) parentCode: string | null;
  @Field(() => Int) depth: number;
  @Field(() => Boolean) isSystem: boolean;
  @Field(() => Boolean) isControl: boolean;
  @Field(() => Boolean) allowManualEntries: boolean;
  @Field(() => Boolean) isActive: boolean;
  @Field(() => Float) balance: number;
  @Field(() => Int) entryCount: number;
  /** Los códigos de enlace que apuntan a esta cuenta. */
  @Field(() => [String]) mappingCodes: string[];
}

/** Un enlace entre la operación y una cuenta. */
@ObjectType()
export class MappingRow {
  @Field(() => String) uuid: string;
  @Field(() => String) mappingCode: string;
  @Field(() => String, { nullable: true }) description: string | null;
  @Field(() => String) accountUuid: string;
  @Field(() => String) accountCode: string;
  @Field(() => String) accountName: string;
  @Field(() => Boolean) isActive: boolean;
}

/** Un período contable. */
@ObjectType()
export class PeriodRow {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => Date) startDate: Date;
  @Field(() => Date) endDate: Date;
  @Field(() => String) status: string;
  @Field(() => Int) entryCount: number;
  @Field(() => Int) draftCount: number;
  @Field(() => Float) totalDebit: number;
  @Field(() => Float) result: number;
  @Field(() => Date, { nullable: true }) closedAt: Date | null;
  @Field(() => String, { nullable: true }) closedByName: string | null;
  /** true si es el período que contiene hoy. */
  @Field(() => Boolean) isCurrent: boolean;
  @Field(() => [String]) allowedActions: string[];
}

/** Una cuenta bancaria o caja fuerte, con lo que hay pendiente de conciliar. */
@ObjectType()
export class FinancialAccountRow {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => String) type: string;
  @Field(() => String) currencyCode: string;
  @Field(() => String, { nullable: true }) accountNumber: string | null;
  @Field(() => String, { nullable: true }) bankName: string | null;
  @Field(() => String, { nullable: true }) branchName: string | null;
  @Field(() => String, { nullable: true }) accountingAccountCode: string | null;
  @Field(() => Float) openingBalance: number;
  @Field(() => Float) currentBalance: number;
  @Field(() => Boolean) isActive: boolean;

  @Field(() => Int) pendingCount: number;
  @Field(() => Float) pendingAmount: number;
  @Field(() => Date, { nullable: true }) lastMovementDate: Date | null;
  /** La conciliación abierta, si hay una. */
  @Field(() => String, { nullable: true }) openReconciliationUuid:
    string | null;
  @Field(() => Date, { nullable: true }) lastReconciledUntil: Date | null;
}

/** Un movimiento del estado de cuenta del banco. */
@ObjectType()
export class BankTransactionRow {
  @Field(() => String) uuid: string;
  @Field(() => Date) transactionDate: Date;
  @Field(() => String) type: string;
  @Field(() => Float) amount: number;
  /** El monto con su signo: negativo es lo que salió de la cuenta. */
  @Field(() => Float) signedAmount: number;
  @Field(() => String, { nullable: true }) reference: string | null;
  @Field(() => String, { nullable: true }) description: string | null;
  @Field(() => Boolean) reconciled: boolean;
  @Field(() => Date, { nullable: true }) reconciledAt: Date | null;
  @Field(() => String) accountName: string;
  @Field(() => String, { nullable: true }) createdByName: string | null;
  @Field(() => String, { nullable: true }) journalEntryNumber: string | null;
}

/** Los movimientos bancarios con sus totales. */
@ObjectType()
export class BankTransactionsView {
  @Field(() => [BankTransactionRow]) data: BankTransactionRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
  @Field(() => Float) filteredIn: number;
  @Field(() => Float) filteredOut: number;
  @Field(() => Int) pendingCount: number;
}

/** Una conciliación bancaria. */
@ObjectType()
export class ReconciliationRow {
  @Field(() => String) uuid: string;
  @Field(() => String) accountName: string;
  @Field(() => Date) statementStartDate: Date;
  @Field(() => Date) statementEndDate: Date;
  @Field(() => Float) openingBalance: number;
  @Field(() => Float) closingBalance: number;
  @Field(() => Float) systemBalance: number;
  @Field(() => Float) differenceAmount: number;
  @Field(() => String) status: string;
  @Field(() => Int) pendingCount: number;
  @Field(() => Int) reconciledCount: number;
  @Field(() => String, { nullable: true }) createdByName: string | null;
  @Field(() => String, { nullable: true }) completedByName: string | null;
  @Field(() => Date, { nullable: true }) completedAt: Date | null;
  @Field(() => [String]) allowedActions: string[];
}

/** Lo que devuelve el barrido de contabilización. */
@ObjectType()
export class PostingOutcome {
  @Field(() => String) sourceType: string;
  @Field(() => String) label: string;
  @Field(() => Int) posted: number;
  @Field(() => Int) skipped: number;
  @Field(() => Float) amount: number;
}
