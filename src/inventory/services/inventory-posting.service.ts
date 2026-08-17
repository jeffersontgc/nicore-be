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

  /** Toma el saldo de la variante en la sucursal y lo bloquea. */
  private async lockBalance(
    manager: EntityManager,
    input: PostingInput,
  ): Promise<{ quantity: string; reserved_quantity: string } | undefined> {
    const [balance] = await manager.query<
      Array<{ quantity: string; reserved_quantity: string }>
    >(
      `
      SELECT quantity, reserved_quantity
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
