import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

import {
  InventoryAdjustmentStatus,
  InventoryMovementType,
  InventoryTransferStatus,
} from '../../utils/enums';

/**
 * Una fila de la pantalla de existencias.
 *
 * Plana y no la entidad con sus relaciones: la tabla necesita de cada saldo el
 * nombre del producto, su SKU, su unidad y su sucursal, y pedirlo con
 * relaciones trae el producto entero por fila. Con quinientas variantes en dos
 * sucursales son mil objetos anidados para pintar una tabla de texto.
 */
@ObjectType()
export class StockRow {
  @Field(() => String) variantUuid: string;
  @Field(() => String) productUuid: string;
  @Field(() => String) productName: string;
  @Field(() => String, { nullable: true }) variantName: string | null;
  @Field(() => String) sku: string;
  @Field(() => String) unit: string;
  @Field(() => String, { nullable: true }) categoryName: string | null;

  @Field(() => String) branchUuid: string;
  @Field(() => String) branchName: string;

  @Field(() => Float) quantity: number;
  /** Comprometido en un pedido: está en el estante pero no se puede vender. */
  @Field(() => Float) reservedQuantity: number;
  @Field(() => Float) availableQuantity: number;

  /** Por debajo de esto la variante sale en "por acabarse". Cero si no se fijó. */
  @Field(() => Float) minimumStock: number;
  @Field(() => Float) reorderQuantity: number;

  @Field(() => Float) averageCost: number;
  /** `quantity × averageCost`. Lo que vale lo que hay en el estante. */
  @Field(() => Float) stockValue: number;

  @Field(() => Date, { nullable: true }) updatedAt: Date | null;
}

@ObjectType()
export class StockPaginated {
  @Field(() => [StockRow]) data: StockRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;

  /**
   * Lo que vale todo el inventario del filtro, no solo la página.
   *
   * Va en la respuesta y no se suma en la pantalla porque la pantalla solo ve
   * veinticinco filas: sumarlas daría el valor de la página y lo llamaría el
   * valor del inventario.
   */
  @Field(() => Float) totalValue: number;
}

/** Una fila del libro de inventario. */
@ObjectType()
export class LedgerRow {
  @Field(() => String) uuid: string;
  @Field(() => InventoryMovementType) movementType: InventoryMovementType;
  /** Con su signo: negativo si salió. */
  @Field(() => Float) quantity: number;
  @Field(() => Float, { nullable: true }) quantityBefore: number | null;
  @Field(() => Float, { nullable: true }) quantityAfter: number | null;
  @Field(() => Float, { nullable: true }) unitCost: number | null;

  @Field(() => String) productName: string;
  @Field(() => String) sku: string;
  @Field(() => String) branchName: string;
  @Field(() => String, { nullable: true }) userName: string | null;

  /**
   * De qué documento salió el movimiento: el número de la venta, del ajuste o
   * del traslado. Sin él, el libro dice que salieron tres unidades y no por qué.
   */
  @Field(() => String, { nullable: true }) documentNumber: string | null;

  @Field(() => Date) createdAt: Date;
}

@ObjectType()
export class LedgerPaginated {
  @Field(() => [LedgerRow]) data: LedgerRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}

/** Un ajuste, tal como se lista. */
@ObjectType()
export class AdjustmentRow {
  @Field(() => String) uuid: string;
  @Field(() => String) adjustmentNumber: string;
  @Field(() => InventoryAdjustmentStatus) status: InventoryAdjustmentStatus;
  @Field(() => String, { nullable: true }) reason: string | null;
  @Field(() => String) branchName: string;
  @Field(() => String, { nullable: true }) userName: string | null;
  @Field(() => Int) lineCount: number;
  /** Cuántas líneas cambiaron algo. El resto cuadraron. */
  @Field(() => Int) changedCount: number;
  /** Suma de las diferencias, con signo. */
  @Field(() => Float) netDifference: number;
  /** Lo que costó la diferencia. Negativo es mercadería perdida. */
  @Field(() => Float) valueDifference: number;
  @Field(() => Date) createdAt: Date;
}

@ObjectType()
export class AdjustmentsPaginated {
  @Field(() => [AdjustmentRow]) data: AdjustmentRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}

/** Un traslado, tal como se lista. */
@ObjectType()
export class TransferRow {
  @Field(() => String) uuid: string;
  @Field(() => String) transferNumber: string;
  @Field(() => InventoryTransferStatus) status: InventoryTransferStatus;
  @Field(() => String) sourceBranchName: string;
  @Field(() => String) destinationBranchName: string;
  @Field(() => Int) lineCount: number;
  @Field(() => Float) requestedTotal: number;
  @Field(() => Float) shippedTotal: number;
  @Field(() => Float) receivedTotal: number;
  @Field(() => String, { nullable: true }) notes: string | null;
  @Field(() => Date, { nullable: true }) shippedAt: Date | null;
  @Field(() => Date, { nullable: true }) receivedAt: Date | null;
  @Field(() => Date) createdAt: Date;
}

@ObjectType()
export class TransfersPaginated {
  @Field(() => [TransferRow]) data: TransferRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}

/** Una línea de un documento de inventario, ya resuelta para pintarla. */
@ObjectType()
export class DocumentLineRow {
  @Field(() => String) variantUuid: string;
  @Field(() => String) productName: string;
  @Field(() => String) sku: string;
  @Field(() => String) unit: string;
  /** En un ajuste, lo que decía el sistema; en un traslado, lo pedido. */
  @Field(() => Float) expected: number;
  /** En un ajuste, lo contado; en un traslado, lo enviado. */
  @Field(() => Float) actual: number;
  /** En un traslado, lo recibido. En un ajuste va en cero. */
  @Field(() => Float) received: number;
  @Field(() => Float) difference: number;
  @Field(() => String, { nullable: true }) reason: string | null;
}
