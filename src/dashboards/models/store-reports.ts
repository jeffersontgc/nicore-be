import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

import { CashSessionStatus, PaymentMethodType } from '../../utils/enums';

/**
 * El período que de verdad se midió, devuelto con cada reporte.
 *
 * No es decoración: sin `from`/`to` resueltos, una pantalla que no mandó fechas
 * no sabe qué rango está pintando. Y `timezone` importa porque **es la de la
 * tienda**, no la de la plataforma: es la que decide a qué día pertenece una
 * venta de las siete de la noche. Ver docs/sales-history.md, regla 1.
 */
@ObjectType()
export class StoreReportPeriod {
  /** `YYYY-MM-DD`, inclusive, en la zona de la tienda. */
  @Field(() => String) from: string;

  /** `YYYY-MM-DD`, inclusive. */
  @Field(() => String) to: string;

  /** Zona de la tienda (`stores.timezone`). */
  @Field(() => String) timezone: string;

  /** Moneda de la tienda: los montos vienen en ella, sin convertir. */
  @Field(() => String) currencyCode: string;

  /**
   * Si la tienda traslada impuesto (`store_settings.tax_enabled`).
   *
   * La pantalla lo necesita para decidir si pinta la línea de IVA. Una pulpería
   * de cuota fija con "IVA: C$0.00" parece un sistema roto. Ver docs/taxes.md.
   */
  @Field(() => Boolean) taxEnabled: boolean;

  /** Nombre de la sucursal filtrada, o null si son todas. */
  @Field(() => String, { nullable: true }) branchName: string | null;
}

// ─── Ventas ──────────────────────────────────────────────────────────────────

/**
 * Lo que se vendió y lo que entró, que **no son el mismo número**.
 *
 * Un día puede cerrar con C$5.000 vendidos y C$3.000 en caja porque C$2.000 se
 * fiaron; y al día siguiente entrar C$800 de abonos que no son venta de ese
 * día. Si el reporte enseñara un solo total, el dueño lo leería mal.
 * Ver docs/sales-history.md, regla 3.
 */
@ObjectType()
export class StoreSalesSummary {
  /** Vendido bruto: suma de las ventas que no están canceladas ni en borrador. */
  @Field(() => Float) sold: number;

  /** Devoluciones del período. Restan de lo vendido y de lo cobrado. */
  @Field(() => Float) returned: number;

  /** `sold − returned`. */
  @Field(() => Float) netSold: number;

  /** Lo que se pagó en el momento de la venta (sin la parte fiada). */
  @Field(() => Float) paidOnSale: number;

  /** Lo que quedó fiado en las ventas del período. */
  @Field(() => Float) credited: number;

  /** Abonos a fiado recibidos en el período, sean de la venta que sean. */
  @Field(() => Float) creditPayments: number;

  /** Entró de verdad: `paidOnSale + creditPayments − returned`. */
  @Field(() => Float) collected: number;

  @Field(() => Float) subtotal: number;
  @Field(() => Float) discountTotal: number;

  /** Impuesto trasladado. Es cero y no se pinta si la tienda no lo traslada. */
  @Field(() => Float) taxTotal: number;

  @Field(() => Int) saleCount: number;

  /** Se muestran pero no suman: esconderlas descuadra el conteo de tickets. */
  @Field(() => Int) cancelledCount: number;

  @Field(() => Int) returnCount: number;

  /** `netSold / saleCount`, o cero sin ventas. */
  @Field(() => Float) averageTicket: number;

  /** Unidades vendidas, sumando las líneas. */
  @Field(() => Float) itemQuantity: number;
}

/**
 * Utilidad bruta del período.
 *
 * Se mide **sin impuesto**: `total − tax_amount` de cada línea. Con impuesto
 * inclusivo el precio de estante lleva el IVA dentro, y contarlo como ingreso
 * infla el margen con dinero que es del fisco. Ver docs/taxes.md.
 */
@ObjectType()
export class StoreProfitSummary {
  /** Ingreso neto de impuesto de las líneas vendidas. */
  @Field(() => Float) revenue: number;

  /** Costo: `cantidad × cost_price_snapshot` de cada línea. */
  @Field(() => Float) cost: number;

  @Field(() => Float) profit: number;

  /** Porcentaje sobre el ingreso. Cero si no hubo ingreso. */
  @Field(() => Float) margin: number;

  /**
   * Líneas vendidas sin costo guardado.
   *
   * `sale_items.cost_price_snapshot` es nullable. Cuando falta, esa línea entra
   * con costo cero y **la utilidad sale más alta de lo que es**. Se devuelve el
   * conteo para que la pantalla lo avise en vez de mentir en silencio.
   */
  @Field(() => Int) linesWithoutCost: number;

  @Field(() => Int) totalLines: number;
}

/** Un día de la serie. Los días sin ventas vienen en cero, no faltan. */
@ObjectType()
export class StoreDailyPoint {
  /** `YYYY-MM-DD` en la zona de la tienda. */
  @Field(() => String) day: string;

  @Field(() => Float) sold: number;
  @Field(() => Float) collected: number;
  @Field(() => Float) credited: number;
  @Field(() => Int) saleCount: number;
}

/**
 * Portada de los reportes de la tienda.
 *
 * Corta a propósito: lo que se mira al abrir. Cada desglose vive en su propia
 * consulta y se pide cuando se abre esa sección, igual que en el console.
 */
@ObjectType()
export class StoreReportSummary {
  @Field(() => StoreReportPeriod) period: StoreReportPeriod;
  @Field(() => StoreSalesSummary) sales: StoreSalesSummary;
  @Field(() => StoreProfitSummary) profit: StoreProfitSummary;

  /** Gastos registrados en el período (sin borradores ni cancelados). */
  @Field(() => Float) expenses: number;

  /**
   * `profit − expenses`. **Aproximado, y hay que decirlo en pantalla.**
   *
   * No es un estado de resultados: no incluye las compras —que entran al costo
   * por inventario, no como gasto—, ni depreciación, ni planilla que no esté
   * registrada como gasto.
   */
  @Field(() => Float) operatingResult: number;

  /** Serie diaria del rango, sin huecos. */
  @Field(() => [StoreDailyPoint]) daily: StoreDailyPoint[];

  @Field(() => Date) generatedAt: Date;
}

// ─── Desgloses de la venta ───────────────────────────────────────────────────

@ObjectType()
export class StorePaymentMethodRow {
  @Field(() => String) name: string;
  @Field(() => PaymentMethodType) type: PaymentMethodType;
  @Field(() => Float) amount: number;
  @Field(() => Int) count: number;
}

@ObjectType()
export class StoreBranchSalesRow {
  @Field(() => String) branchUuid: string;
  @Field(() => String) branchName: string;
  @Field(() => Float) sold: number;
  @Field(() => Float) credited: number;
  @Field(() => Int) saleCount: number;
}

/**
 * Quién registró la venta.
 *
 * Sale de `sales.created_by` y **no de `sale_sellers`**. El segundo reparte una
 * venta entre varias personas por porcentaje de comisión: armar el desglose con
 * eso rompe dos veces —la suma de las personas deja de dar el total, y una
 * tienda sin comisiones no tiene ni una fila—. Ver docs/sales-history.md,
 * regla 4.
 */
@ObjectType()
export class StoreSellerSalesRow {
  @Field(() => String) userUuid: string;
  @Field(() => String) name: string;
  @Field(() => Float) sold: number;
  @Field(() => Float) credited: number;
  @Field(() => Int) saleCount: number;
  @Field(() => Float) averageTicket: number;
}

/** Una hora del reloj, de 0 a 23, en la zona de la tienda. */
@ObjectType()
export class StoreHourRow {
  @Field(() => Int) hour: number;
  @Field(() => Float) sold: number;
  @Field(() => Int) saleCount: number;
}

/** Día de la semana: 0 domingo … 6 sábado, como `EXTRACT(DOW)`. */
@ObjectType()
export class StoreWeekdayRow {
  @Field(() => Int) weekday: number;
  @Field(() => Float) sold: number;
  @Field(() => Int) saleCount: number;
}

@ObjectType()
export class StoreSalesBreakdown {
  @Field(() => StoreReportPeriod) period: StoreReportPeriod;

  @Field(() => [StorePaymentMethodRow])
  byPaymentMethod: StorePaymentMethodRow[];
  @Field(() => [StoreBranchSalesRow]) byBranch: StoreBranchSalesRow[];
  @Field(() => [StoreSellerSalesRow]) bySeller: StoreSellerSalesRow[];

  /** Las 24 horas, incluidas las que no vendieron nada. */
  @Field(() => [StoreHourRow]) byHour: StoreHourRow[];

  /** Los 7 días, incluidos los cerrados. */
  @Field(() => [StoreWeekdayRow]) byWeekday: StoreWeekdayRow[];
}

// ─── Productos ───────────────────────────────────────────────────────────────

@ObjectType()
export class StoreProductRow {
  @Field(() => String) variantUuid: string;
  @Field(() => String) productName: string;
  @Field(() => String, { nullable: true }) variantName: string | null;
  @Field(() => String) sku: string;
  @Field(() => String, { nullable: true }) categoryName: string | null;

  @Field(() => Float) quantity: number;

  /** Ingreso neto de impuesto. */
  @Field(() => Float) revenue: number;

  @Field(() => Float) cost: number;
  @Field(() => Float) profit: number;
  @Field(() => Float) margin: number;

  /** En cuántos tickets distintos apareció. */
  @Field(() => Int) saleCount: number;
}

@ObjectType()
export class StoreCategoryRow {
  @Field(() => String, { nullable: true }) categoryUuid: string | null;

  /** "Sin categoría" cuando el producto no tiene ninguna. */
  @Field(() => String) categoryName: string;

  @Field(() => Float) quantity: number;
  @Field(() => Float) revenue: number;
  @Field(() => Float) profit: number;
}

@ObjectType()
export class StoreProductPerformance {
  @Field(() => StoreReportPeriod) period: StoreReportPeriod;

  /** Los que más facturan. */
  @Field(() => [StoreProductRow]) topByRevenue: StoreProductRow[];

  /** Los que más salen. No son los mismos, y confundirlos cuesta plata. */
  @Field(() => [StoreProductRow]) topByQuantity: StoreProductRow[];

  /** Los que más dejan. Un producto puede facturar mucho y dejar poco. */
  @Field(() => [StoreProductRow]) topByProfit: StoreProductRow[];

  @Field(() => [StoreCategoryRow]) byCategory: StoreCategoryRow[];

  /** Variantes activas que no se vendieron ni una vez en el período. */
  @Field(() => Int) unsoldVariants: number;
}

// ─── Existencias ─────────────────────────────────────────────────────────────

@ObjectType()
export class StoreStockRow {
  @Field(() => String) variantUuid: string;
  @Field(() => String) productName: string;
  @Field(() => String, { nullable: true }) variantName: string | null;
  @Field(() => String) sku: string;
  @Field(() => String) branchName: string;

  @Field(() => Float) quantity: number;
  @Field(() => Float) minimumStock: number;
  @Field(() => Float) reorderPoint: number;
  @Field(() => Float) averageCost: number;

  /** Días desde la última salida. Null si nunca salió. */
  @Field(() => Int, { nullable: true }) daysWithoutMovement: number | null;
}

/**
 * Existencias: es una foto de **hoy**, no del rango.
 *
 * No hay histórico de saldos por fecha en el modelo, así que un "valor del
 * inventario al 30 de junio" no se puede responder sin inventarlo. Se dice aquí
 * para que nadie lo pida a la pantalla.
 */
@ObjectType()
export class StoreInventoryReport {
  @Field(() => String) timezone: string;
  @Field(() => String) currencyCode: string;
  @Field(() => String, { nullable: true }) branchName: string | null;

  /** Valor a costo promedio de lo que hay en existencia. */
  @Field(() => Float) stockValueAtCost: number;

  /** Lo mismo valorado al precio de venta base. */
  @Field(() => Float) stockValueAtRetail: number;

  @Field(() => Float) totalUnits: number;
  @Field(() => Int) variantCount: number;

  /** Cuántas variantes están en cero o por debajo. */
  @Field(() => Int) outOfStockCount: number;

  @Field(() => Int) lowStockCount: number;

  /** Por debajo del mínimo o del punto de reposición. */
  @Field(() => [StoreStockRow]) lowStock: StoreStockRow[];

  /** Con existencia y sin una sola salida en la ventana consultada. */
  @Field(() => [StoreStockRow]) stale: StoreStockRow[];

  @Field(() => Int) staleCount: number;

  /** Ventana usada para "sin rotación", en días. */
  @Field(() => Int) staleDays: number;

  @Field(() => Date) generatedAt: Date;
}

// ─── Fiado ───────────────────────────────────────────────────────────────────

@ObjectType()
export class StoreAgingBucket {
  /** `AL_DIA`, `D1_30`, `D31_60`, `D61_90`, `D90_MAS`, `SIN_FECHA`. */
  @Field(() => String) bucket: string;
  @Field(() => Float) amount: number;
  @Field(() => Int) customerCount: number;
}

@ObjectType()
export class StoreDebtorRow {
  @Field(() => String) customerUuid: string;
  @Field(() => String) name: string;
  @Field(() => String, { nullable: true }) phone: string | null;
  @Field(() => String, { nullable: true }) identityDocument: string | null;

  @Field(() => Float) balance: number;
  @Field(() => Float) creditLimit: number;

  /** `creditLimit − balance`, nunca negativo. */
  @Field(() => Float) available: number;

  /** Fecha esperada más vieja todavía sin saldar la cuenta. */
  @Field(() => Date, { nullable: true }) oldestDueDate: Date | null;

  /** Días desde esa fecha. Cero si no venció o no hay fecha. */
  @Field(() => Int) daysOverdue: number;

  @Field(() => Date, { nullable: true }) lastPaymentAt: Date | null;
}

/**
 * Cuentas por cobrar.
 *
 * **La antigüedad es aproximada, y conviene saberlo.** El modelo guarda el
 * saldo de la cuenta, no qué cargo concreto quedó sin pagar: no hay
 * `paid_amount` por movimiento. Así que la mora se calcula con la fecha
 * esperada más vieja de la cuenta mientras esta siga debiendo, que es la regla
 * acordada en docs/store-credit.md — "morosos cuando la fecha esperada ya
 * pasó"—, no una imputación cargo a cargo.
 *
 * No se cobran intereses ni mora: en el fiado de barrio no se estila.
 */
@ObjectType()
export class StoreCreditReport {
  @Field(() => StoreReportPeriod) period: StoreReportPeriod;

  /** Deuda viva de toda la tienda. Es de la tienda, no de la sucursal. */
  @Field(() => Float) balance: number;

  @Field(() => Int) debtorCount: number;

  /** Saldo de las cuentas cuya fecha esperada más vieja ya pasó. */
  @Field(() => Float) overdueBalance: number;

  @Field(() => Int) overdueCount: number;

  /** Suma de los límites concedidos. */
  @Field(() => Float) creditLimit: number;

  /** Fiado en el período. */
  @Field(() => Float) credited: number;

  /** Abonado en el período. */
  @Field(() => Float) creditPayments: number;

  @Field(() => [StoreAgingBucket]) aging: StoreAgingBucket[];
  @Field(() => [StoreDebtorRow]) topDebtors: StoreDebtorRow[];
}

// ─── Caja ────────────────────────────────────────────────────────────────────

@ObjectType()
export class StoreCashSessionRow {
  @Field(() => String) sessionUuid: string;
  @Field(() => String) registerName: string;
  @Field(() => String) branchName: string;
  @Field(() => String) openedByName: string;
  @Field(() => String, { nullable: true }) closedByName: string | null;
  @Field(() => CashSessionStatus) status: CashSessionStatus;

  @Field(() => Date) openedAt: Date;
  @Field(() => Date, { nullable: true }) closedAt: Date | null;

  @Field(() => Float) openingAmount: number;
  @Field(() => Float, { nullable: true }) expectedAmount: number | null;
  @Field(() => Float, { nullable: true }) countedAmount: number | null;

  /** Negativo es faltante; positivo, sobrante. */
  @Field(() => Float, { nullable: true }) differenceAmount: number | null;

  @Field(() => String, { nullable: true }) closingNotes: string | null;
}

/** Diferencias acumuladas de una persona en el rango. */
@ObjectType()
export class StoreCashierRow {
  @Field(() => String) userUuid: string;
  @Field(() => String) name: string;
  @Field(() => Int) sessionCount: number;
  @Field(() => Float) difference: number;
  @Field(() => Float) shortage: number;
  @Field(() => Float) overage: number;
}

/**
 * Arqueos del período.
 *
 * **Lo que se suma y lo que no** es la trampa clásica del reporte diario:
 * las diferencias se suman —si un turno cerró en 0 y otro en −50, el día cerró
 * en −50—; el fondo inicial y el efectivo contado **no**, porque los billetes
 * con que abre María son los que dejó Juan y sumarlos inventa dinero que nunca
 * existió. Ver docs/cash-register.md, sección 4.
 */
@ObjectType()
export class StoreCashReport {
  @Field(() => StoreReportPeriod) period: StoreReportPeriod;

  @Field(() => Int) sessionCount: number;

  /** Turnos que siguen abiertos dentro del rango. */
  @Field(() => Int) openCount: number;

  /** Suma de las diferencias. Esta sí se suma. */
  @Field(() => Float) totalDifference: number;

  @Field(() => Float) totalShortage: number;
  @Field(() => Float) totalOverage: number;

  /** Turnos que cerraron con diferencia distinta de cero. */
  @Field(() => Int) sessionsWithDifference: number;

  /**
   * Si la tienda cierra caja por persona (`cash_session_per_user`).
   *
   * Con `false` hay una sola sesión compartida y el desglose por cajero deja de
   * significar lo que parece: quien cierra no es necesariamente quien vendió.
   */
  @Field(() => Boolean) sessionPerUser: boolean;

  @Field(() => [StoreCashSessionRow]) sessions: StoreCashSessionRow[];
  @Field(() => [StoreCashierRow]) byCashier: StoreCashierRow[];
}

// ─── Gastos y compras ────────────────────────────────────────────────────────

@ObjectType()
export class StoreExpenseCategoryRow {
  @Field(() => String, { nullable: true }) categoryUuid: string | null;
  @Field(() => String) categoryName: string;
  @Field(() => Float) amount: number;
  @Field(() => Int) count: number;
}

@ObjectType()
export class StoreSupplierRow {
  @Field(() => String) supplierUuid: string;
  @Field(() => String) name: string;
  @Field(() => Float) purchased: number;
  @Field(() => Float) paid: number;

  /** Lo que queda debiéndole. */
  @Field(() => Float) outstanding: number;

  @Field(() => Int) purchaseCount: number;
}

/**
 * Salidas del período: gastos y compras.
 *
 * Van juntos y **contados aparte** porque no son lo mismo: el gasto se consume
 * —luz, alquiler, transporte— y la compra es mercadería que sigue siendo tuya,
 * en el estante. Sumarlos en un solo número haría creer que el negocio perdió
 * dinero el mes que se abasteció.
 */
@ObjectType()
export class StoreExpensesReport {
  @Field(() => StoreReportPeriod) period: StoreReportPeriod;

  @Field(() => Float) expenseTotal: number;
  @Field(() => Float) expensePaid: number;
  @Field(() => Float) expenseOutstanding: number;
  @Field(() => Int) expenseCount: number;

  @Field(() => Float) purchaseTotal: number;
  @Field(() => Float) purchasePaid: number;

  /** Cuentas por pagar de las compras del período. */
  @Field(() => Float) purchaseOutstanding: number;

  @Field(() => Int) purchaseCount: number;

  @Field(() => [StoreExpenseCategoryRow]) byCategory: StoreExpenseCategoryRow[];
  @Field(() => [StoreSupplierRow]) bySupplier: StoreSupplierRow[];
}

// ─── Evolución ───────────────────────────────────────────────────────────────

@ObjectType()
export class StoreMonthPoint {
  /** `YYYY-MM` en la zona de la tienda. */
  @Field(() => String) month: string;

  @Field(() => Float) sold: number;
  @Field(() => Float) collected: number;
  @Field(() => Float) credited: number;
  @Field(() => Float) profit: number;
  @Field(() => Float) expenses: number;
  @Field(() => Int) saleCount: number;
}

/**
 * Serie mensual sin huecos.
 *
 * Los meses se generan con `generate_series` y las métricas se pegan con
 * `LEFT JOIN`: un mes cerrado tiene que aparecer en cero. Si desapareciera, el
 * gráfico dibujaría una recta entre los dos meses vecinos y sugeriría una
 * continuidad que no existió.
 */
@ObjectType()
export class StoreSalesTrend {
  @Field(() => String) timezone: string;
  @Field(() => String) currencyCode: string;
  @Field(() => String, { nullable: true }) branchName: string | null;
  @Field(() => [StoreMonthPoint]) points: StoreMonthPoint[];
}
