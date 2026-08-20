import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { InventoryBalance } from '../entities/inventory-balance.entity';
import { InventoryMovement } from '../entities/inventory-movement.entity';
import { InventoryMovementType } from '../../utils/enums';

/** Lo que hace falta para mover una variante. */
export interface PostingInput {
  storeId: number;
  storeBranchId: number;
  productVariantId: number;
  /** Siempre positiva. La dirección la marca `movementType`. */
  quantity: number;
  unitCost?: number;
  userId: number;
  /** Nombre del producto, solo para poder escribir un error legible. */
  productName: string;
}

/** Fila de saldo ya bloqueada. Postgres entrega los `numeric` como texto. */
interface LockedBalance {
  quantity: string;
  reserved_quantity: string;
  average_cost: string | null;
}

/**
 * Contabilidad de existencias.
 *
 * Separado del servicio de consulta de inventario porque hace lo contrario:
 * aquel lee saldos, este los mueve. Y separado del de ventas porque el mismo
 * asiento lo van a necesitar las compras, los ajustes y los traslados.
 *
 * Todos los métodos **reciben el `EntityManager`** de la operación que los
 * llama. Una salida de inventario que se confirma cuando la venta se cayó es
 * mercadería que desaparece del sistema y sigue en el estante.
 */
@Injectable()
export class InventoryPostingService {
  /**
   * Descuenta una venta del saldo y deja el movimiento.
   *
   * El saldo se bloquea con `FOR UPDATE` antes de leerlo. Sin el bloqueo, dos
   * cajas vendiendo la última unidad al mismo tiempo leen "1 disponible" las
   * dos, y las dos la venden: el saldo termina en −1 sin que ninguna regla
   * llegara a saltar.
   */
  async postSaleOut(
    manager: EntityManager,
    input: PostingInput & { saleItemId: number; allowNegative: boolean },
  ): Promise<void> {
    const balance = await this.lockBalance(manager, input);
    const before = Number(balance?.quantity ?? 0);
    const after = before - input.quantity;

    if (!input.allowNegative && after < 0) {
      // El error dice qué hay, no solo que no se puede.
      throw new BadRequestException(
        before > 0
          ? `Solo quedan ${this.formatQuantity(before)} de ${input.productName} y se están vendiendo ${this.formatQuantity(input.quantity)}.`
          : `No queda ${input.productName} en esta sucursal.`,
      );
    }

    await this.moveBalance(manager, input, after);
    await manager.insert(InventoryMovement, {
      uuid: uuidv4(),
      storeId: input.storeId,
      storeBranchId: input.storeBranchId,
      productVariantId: input.productVariantId,
      movementType: InventoryMovementType.SALE_OUT,
      // El movimiento guarda la cantidad en negativo: así la suma de la columna
      // de una variante da su saldo, sin tener que interpretar cada tipo.
      quantity: -input.quantity,
      unitCost: input.unitCost,
      quantityBefore: before,
      quantityAfter: after,
      saleItemId: input.saleItemId,
      createdBy: input.userId,
    });
  }

  /**
   * Devuelve al estante lo que una venta anulada había sacado.
   *
   * Es el mismo asiento al revés y con su propio tipo: `RETURN_IN`. Borrar el
   * movimiento original en vez de compensarlo dejaría el libro de inventario
   * sin rastro de que la mercadería salió y volvió.
   */
  async postSaleReturn(
    manager: EntityManager,
    input: PostingInput & { saleItemId: number },
  ): Promise<void> {
    const balance = await this.lockBalance(manager, input);
    const before = Number(balance?.quantity ?? 0);
    const after = before + input.quantity;

    await this.moveBalance(manager, input, after);
    await manager.insert(InventoryMovement, {
      uuid: uuidv4(),
      storeId: input.storeId,
      storeBranchId: input.storeBranchId,
      productVariantId: input.productVariantId,
      movementType: InventoryMovementType.RETURN_IN,
      quantity: input.quantity,
      unitCost: input.unitCost,
      quantityBefore: before,
      quantityAfter: after,
      saleItemId: input.saleItemId,
      createdBy: input.userId,
    });
  }

  /**
   * Carga la existencia con la que un producto entra al catálogo.
   *
   * **Entra por el libro, no escribiendo el saldo.** La mercadería que ya
   * estaba en el estante antes del sistema tiene que dejar su movimiento igual
   * que cualquier otra, o el inventario arranca con un número que ninguna fila
   * explica y la primera vez que no cuadre no habrá dónde mirar.
   *
   * Va como `ADJUSTMENT_IN` **sin documento de ajuste**, y esa distinción es a
   * propósito: `inventory_adjustments` modela un conteo —lo que dice el sistema
   * contra lo que hay— y en una carga inicial no hay nada contra qué comparar.
   * El ajuste por conteo es otra operación y vive en su propio módulo.
   */
  async postOpeningStock(
    manager: EntityManager,
    input: PostingInput,
  ): Promise<void> {
    const balance = await this.lockBalance(manager, input);
    const before = Number(balance?.quantity ?? 0);
    const after = before + input.quantity;

    await this.moveBalance(manager, input, after);
    await manager.insert(InventoryMovement, {
      uuid: uuidv4(),
      storeId: input.storeId,
      storeBranchId: input.storeBranchId,
      productVariantId: input.productVariantId,
      movementType: InventoryMovementType.ADJUSTMENT_IN,
      quantity: input.quantity,
      unitCost: input.unitCost,
      quantityBefore: before,
      quantityAfter: after,
      createdBy: input.userId,
    });
  }

  /**
   * Asienta la diferencia de un conteo.
   *
   * Recibe la cantidad **contada**, no la diferencia, y saca la diferencia del
   * saldo que acaba de bloquear. Es al revés de como se pediría por comodidad, y
   * es a propósito: si el cliente mandara la diferencia, dos conteos
   * simultáneos de la misma variante aplicarían los dos su resta sobre el mismo
   * saldo de partida y el resultado no sería ninguno de los dos conteos.
   *
   * Devuelve lo que se movió para que el ajuste pueda guardar su línea con el
   * antes, el después y la diferencia ya resueltos.
   */
  async postCountedAdjustment(
    manager: EntityManager,
    input: Omit<PostingInput, 'quantity'> & {
      countedQuantity: number;
      adjustmentItemId?: number;
    },
  ): Promise<{ before: number; after: number; difference: number }> {
    const balance = await this.lockBalance(manager, {
      ...input,
      quantity: 0,
    });
    const before = Number(balance?.quantity ?? 0);
    const after = input.countedQuantity;
    const difference = Number((after - before).toFixed(3));

    if (difference === 0) return { before, after, difference };

    await this.moveBalance(manager, { ...input, quantity: 0 }, after);
    await manager.insert(InventoryMovement, {
      uuid: uuidv4(),
      storeId: input.storeId,
      storeBranchId: input.storeBranchId,
      productVariantId: input.productVariantId,
      movementType:
        difference > 0
          ? InventoryMovementType.ADJUSTMENT_IN
          : InventoryMovementType.ADJUSTMENT_OUT,
      // La cantidad va con el signo del movimiento: así la suma de la columna
      // de una variante da su saldo sin tener que interpretar cada tipo.
      quantity: difference,
      unitCost: input.unitCost,
      quantityBefore: before,
      quantityAfter: after,
      adjustmentItemId: input.adjustmentItemId,
      createdBy: input.userId,
    });

    return { before, after, difference };
  }

  /**
   * Saca de la sucursal de origen lo que sale en un traslado.
   *
   * Un traslado son **dos asientos en dos momentos**, no uno: la mercadería sale
   * hoy y llega mañana, y entre los dos no está en ninguna de las dos
   * sucursales. Escribirlo como un solo movimiento haría que el saldo del
   * destino subiera antes de que llegara la camioneta, y ahí se vende algo que
   * todavía está en la carretera.
   */
  async postTransferOut(
    manager: EntityManager,
    input: PostingInput & { transferItemId: number; allowNegative: boolean },
  ): Promise<void> {
    const balance = await this.lockBalance(manager, input);
    const before = Number(balance?.quantity ?? 0);
    const after = before - input.quantity;

    if (!input.allowNegative && after < 0) {
      throw new BadRequestException(
        before > 0
          ? `Solo quedan ${this.formatQuantity(before)} de ${input.productName} en la sucursal de origen y se están trasladando ${this.formatQuantity(input.quantity)}.`
          : `No queda ${input.productName} en la sucursal de origen.`,
      );
    }

    await this.moveBalance(manager, input, after);
    await manager.insert(InventoryMovement, {
      uuid: uuidv4(),
      storeId: input.storeId,
      storeBranchId: input.storeBranchId,
      productVariantId: input.productVariantId,
      movementType: InventoryMovementType.TRANSFER_OUT,
      quantity: -input.quantity,
      unitCost: input.unitCost,
      quantityBefore: before,
      quantityAfter: after,
      transferItemId: input.transferItemId,
      createdBy: input.userId,
    });
  }

  /** Mete en la sucursal de destino lo que llegó de un traslado. */
  async postTransferIn(
    manager: EntityManager,
    input: PostingInput & { transferItemId: number },
  ): Promise<void> {
    const balance = await this.lockBalance(manager, input);
    const before = Number(balance?.quantity ?? 0);
    const after = before + input.quantity;

    await this.moveBalance(manager, input, after);
    await manager.insert(InventoryMovement, {
      uuid: uuidv4(),
      storeId: input.storeId,
      storeBranchId: input.storeBranchId,
      productVariantId: input.productVariantId,
      movementType: InventoryMovementType.TRANSFER_IN,
      quantity: input.quantity,
      unitCost: input.unitCost,
      quantityBefore: before,
      quantityAfter: after,
      transferItemId: input.transferItemId,
      createdBy: input.userId,
    });
  }

  /**
   * Mete lo que llegó de un proveedor, y **recalcula el costo promedio**.
   *
   * El promedio ponderado es el punto de este método. Si se guardara el último
   * costo y ya, la utilidad de lo que quedaba en el estante se recalcularía con
   * el precio de la compra nueva: veinte sacos comprados a 300 y diez a 400 no
   * valen 400 cada uno, valen 333,33. Con el último costo, el reporte de
   * utilidad del mes cambia solo porque llegó un pedido más caro.
   *
   * `last_cost` se guarda igual, porque es la respuesta a otra pregunta —"¿a
   * cómo me lo dejó la última vez?"— y es la que se usa para negociar.
   */
  async postPurchaseIn(
    manager: EntityManager,
    input: PostingInput & { receiptItemId?: number },
  ): Promise<{ averageCost: number }> {
    const balance = await this.lockBalance(manager, input);
    const before = Number(balance?.quantity ?? 0);
    const after = before + input.quantity;
    const previousAverage = Number(balance?.average_cost ?? 0);
    const unitCost = input.unitCost ?? previousAverage;

    // Con saldo negativo o cero el promedio anterior no significa nada: se
    // arranca del costo de esta compra en vez de arrastrar una media sobre
    // mercadería que no está.
    const averageCost =
      before > 0
        ? Number(
            (
              (before * previousAverage + input.quantity * unitCost) /
              after
            ).toFixed(4),
          )
        : Number(unitCost.toFixed(4));

    await this.moveBalance(manager, { ...input, unitCost: averageCost }, after);
    // El promedio y el último costo se escriben aparte: `moveBalance` solo los
    // pone al crear la fila —su `ON CONFLICT` toca cantidad y disponible— y en
    // una variante que ya se había movido el promedio se quedaría en el de la
    // primera compra para siempre.
    await manager.query(
      `UPDATE inventory_balances
          SET average_cost = $3::numeric,
              last_cost    = $4::numeric,
              updated_at   = CURRENT_TIMESTAMP
        WHERE store_branch_id = $1 AND product_variant_id = $2`,
      [input.storeBranchId, input.productVariantId, averageCost, unitCost],
    );

    await manager.insert(InventoryMovement, {
      uuid: uuidv4(),
      storeId: input.storeId,
      storeBranchId: input.storeBranchId,
      productVariantId: input.productVariantId,
      movementType: InventoryMovementType.PURCHASE_IN,
      quantity: input.quantity,
      unitCost,
      quantityBefore: before,
      quantityAfter: after,
      purchaseReceiptItemId: input.receiptItemId,
      createdBy: input.userId,
    });

    return { averageCost };
  }

  /**
   * Saca lo que se le devuelve al proveedor.
   *
   * No admite dejar el saldo en negativo aunque la tienda lo permita para
   * vender: devolver lo que no se tiene no es un descuadre que se arregla
   * contando, es una devolución que no puede ocurrir.
   */
  async postPurchaseReturnOut(
    manager: EntityManager,
    input: PostingInput & { returnItemId?: number },
  ): Promise<void> {
    const balance = await this.lockBalance(manager, input);
    const before = Number(balance?.quantity ?? 0);
    const after = before - input.quantity;

    if (after < 0) {
      throw new BadRequestException(
        before > 0
          ? `Solo quedan ${this.formatQuantity(before)} de ${input.productName} y se están devolviendo ${this.formatQuantity(input.quantity)}.`
          : `No queda ${input.productName} para devolver.`,
      );
    }

    await this.moveBalance(manager, input, after);
    await manager.insert(InventoryMovement, {
      uuid: uuidv4(),
      storeId: input.storeId,
      storeBranchId: input.storeBranchId,
      productVariantId: input.productVariantId,
      movementType: InventoryMovementType.PURCHASE_RETURN_OUT,
      quantity: -input.quantity,
      unitCost: input.unitCost,
      quantityBefore: before,
      quantityAfter: after,
      purchaseReturnItemId: input.returnItemId,
      createdBy: input.userId,
    });
  }

  /** Toma el saldo de la variante en la sucursal y lo bloquea. */
  private async lockBalance(
    manager: EntityManager,
    input: PostingInput,
  ): Promise<LockedBalance | undefined> {
    // El costo promedio viene en el mismo bloqueo: la entrada por compra lo
    // recalcula, y leerlo en una segunda consulta lo dejaría fuera del `FOR
    // UPDATE` — dos recepciones simultáneas promediarían contra el mismo
    // punto de partida.
    const [balance] = await manager.query<LockedBalance[]>(
      `
      SELECT quantity, reserved_quantity, average_cost
        FROM inventory_balances
       WHERE store_branch_id = $1 AND product_variant_id = $2
         FOR UPDATE
      `,
      [input.storeBranchId, input.productVariantId],
    );
    return balance;
  }

  /**
   * Escribe el saldo nuevo, creando la fila si la variante nunca se movió en
   * esta sucursal.
   *
   * `available_quantity` se recalcula siempre a partir de lo reservado: es una
   * columna derivada, y dejarla a mano es garantizar que un día deje de cuadrar
   * con `quantity`.
   */
  private async moveBalance(
    manager: EntityManager,
    input: PostingInput,
    cantidad: number,
  ): Promise<void> {
    // Los `::numeric` no son adorno. Postgres deduce el tipo de un parámetro
    // por el contexto en que aparece, y en `coalesce($6, 0)` el literal `0` lo
    // hacía deducir *integer*: un costo de "32.00" reventaba con "invalid input
    // syntax for type integer". Y pasa incluso cuando la fila ya existe y el
    // INSERT no se ejecuta, porque los tipos se resuelven al preparar.
    await manager.query(
      `
      INSERT INTO inventory_balances
        (uuid, store_id, store_branch_id, product_variant_id,
         quantity, available_quantity, average_cost, last_cost)
      VALUES ($1, $2, $3, $4, $5::numeric, $5::numeric,
              coalesce($6::numeric, 0), $6::numeric)
      ON CONFLICT (store_branch_id, product_variant_id)
      DO UPDATE SET quantity           = $5::numeric,
                    available_quantity = $5::numeric - inventory_balances.reserved_quantity,
                    updated_at         = CURRENT_TIMESTAMP
      `,
      [
        uuidv4(),
        input.storeId,
        input.storeBranchId,
        input.productVariantId,
        cantidad,
        input.unitCost ?? null,
      ],
    );
  }

  /** `3.000` → `3`; `1.500` → `1.5`. Las cantidades llevan tres decimales. */
  private formatQuantity(value: number): string {
    return String(Number(value.toFixed(3)));
  }

  /** Saldo actual de una variante en una sucursal, sin bloquear. */
  async currentQuantity(
    manager: EntityManager,
    storeBranchId: number,
    productVariantId: number,
  ): Promise<number> {
    const balance = await manager.findOne(InventoryBalance, {
      where: { storeBranchId, productVariantId },
      select: { quantity: true },
    });
    return Number(balance?.quantity ?? 0);
  }
}
