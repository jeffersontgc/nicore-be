import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

/**
 * Una línea de la venta, vista desde la devolución.
 *
 * Lo que la hace distinta de la línea original es `alreadyReturned`: **sin eso el
 * mostrador no sabe cuánto queda por devolver**. Un cliente que trajo dos de los
 * cinco tubos el lunes y vuelve el jueves con dos más solo puede devolver tres,
 * y decírselo al confirmar —con un error del servidor— es tarde.
 */
@ObjectType()
export class ReturnableLine {
  /** El uuid de la **línea**, que es lo que la devolución identifica. */
  @Field(() => String) saleItemUuid: string;
  @Field(() => String) productName: string;
  @Field(() => String, { nullable: true }) sku: string | null;

  @Field(() => Float) soldQuantity: number;
  /** Lo ya devuelto de esta línea, en devoluciones anteriores. */
  @Field(() => Float) alreadyReturned: number;
  /** Lo que todavía se puede devolver: vendido menos devuelto. */
  @Field(() => Float) returnable: number;

  @Field(() => Float) unitPrice: number;
  /** Lo que se cobró de verdad por la línea, con su descuento e impuesto. */
  @Field(() => Float) lineTotal: number;
  /**
   * Lo que se devolvería por unidad.
   *
   * Es `lineTotal / soldQuantity` y no el precio de lista: la devolución
   * prorratea lo que el cliente pagó, y con descuento de por medio las dos
   * cifras no coinciden. La pantalla enseña esta para que el importe que anuncia
   * sea el que el servidor va a escribir.
   */
  @Field(() => Float) refundPerUnit: number;
}

/**
 * La venta que el cliente trae al mostrador, lista para devolver.
 *
 * Trae el motivo por el que **no** se puede devolver, si es el caso, en vez de
 * dejar que la pantalla lo deduzca: anulada, pausada o ya devuelta entera son
 * tres situaciones distintas y cada una se explica distinto.
 */
@ObjectType()
export class ReturnableSale {
  @Field(() => String) saleUuid: string;
  @Field(() => String) saleNumber: string;
  @Field(() => Date, { nullable: true }) soldAt: Date | null;
  @Field(() => String) status: string;

  @Field(() => String, { nullable: true }) customerUuid: string | null;
  @Field(() => String, { nullable: true }) customerName: string | null;
  @Field(() => String, { nullable: true }) sellerName: string | null;
  @Field(() => String) branchName: string;

  @Field(() => Float) total: number;
  @Field(() => Float) paidTotal: number;
  @Field(() => Float) creditAmount: number;
  /**
   * Lo que el cliente **todavía debe de esta venta**, con atribución FIFO.
   *
   * Es la cifra que decide si la devolución baja deuda o entrega plata, así que
   * la pantalla la necesita para poder decirlo antes de confirmar.
   */
  @Field(() => Float) owed: number;
  /** Lo ya devuelto de la venta entera, en dinero. */
  @Field(() => Float) returnedTotal: number;

  @Field(() => [ReturnableLine]) lines: ReturnableLine[];

  /** `null` si se puede devolver; el motivo si no. */
  @Field(() => String, { nullable: true }) blockedReason: string | null;
}

/** Una devolución ya hecha. */
@ObjectType()
export class SaleReturnRow {
  @Field(() => String) uuid: string;
  @Field(() => String) returnNumber: string;
  @Field(() => Date) createdAt: Date;

  @Field(() => String) saleNumber: string;
  @Field(() => String, { nullable: true }) saleUuid: string | null;
  @Field(() => String, { nullable: true }) customerName: string | null;
  @Field(() => String, { nullable: true }) createdByName: string | null;

  @Field(() => Int) lineCount: number;
  @Field(() => Float) quantity: number;
  @Field(() => Float) subtotal: number;
  @Field(() => Float) taxTotal: number;
  @Field(() => Float) total: number;

  /** Lo que se le devolvió en plata, por método. */
  @Field(() => Float) refundedInCash: number;
  @Field(() => Float) refundedByOther: number;
  /**
   * Lo que bajó la deuda en vez de salir en plata.
   *
   * Se calcula como el total menos lo devuelto en dinero, que es la misma resta
   * que hace el asiento contable. Presentarlo aparte importa: una devolución de
   * mil córdobas que bajó deuda no tocó la caja, y quien cuadra la gaveta
   * necesita saberlo.
   */
  @Field(() => Float) againstDebt: number;

  @Field(() => String) reason: string;
  @Field(() => String) status: string;
  /** El asiento que la contabilizó, si la tienda lleva libros. */
  @Field(() => String, { nullable: true }) journalEntryNumber: string | null;
}

/** El listado con sus totales, que son del filtro y no de la página. */
@ObjectType()
export class SaleReturnsView {
  @Field(() => [SaleReturnRow]) data: SaleReturnRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;

  /** Lo devuelto en el filtro, en dinero. */
  @Field(() => Float) filteredTotal: number;
  /** De eso, lo que salió de la caja. */
  @Field(() => Float) filteredCash: number;
  /** Y lo que solo bajó deuda. */
  @Field(() => Float) filteredAgainstDebt: number;
  /** Cuántos artículos volvieron al inventario. */
  @Field(() => Float) filteredQuantity: number;
}
