import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import {
  DocumentType,
  InventoryAdjustmentStatus,
  InventoryTransferStatus,
} from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { InventoryAdjustment } from '../entities/inventory-adjustment.entity';
import { InventoryAdjustmentItem } from '../entities/inventory-adjustment-item.entity';
import { StockTransfer } from '../entities/stock-transfer.entity';
import { StockTransferItem } from '../entities/stock-transfer-item.entity';
import {
  CreateAdjustmentInput,
  CreateTransferInput,
  ReceiveTransferInput,
  SetStockLevelsInput,
} from '../dto/inventory.input';
import { InventoryPostingService } from './inventory-posting.service';

/** Una variante ya resuelta, con lo que hace falta para moverla. */
interface ResolvedVariant {
  id: number;
  uuid: string;
  name: string;
  costPrice: number;
}

/**
 * La escritura del inventario.
 *
 * Separado de `InventoryService`, que solo lee, y de
 * `InventoryPostingService`, que solo mueve saldos. Este de en medio es el que
 * conoce los **documentos**: el ajuste por conteo y el traslado, con sus
 * estados y sus reglas.
 *
 * Dos reglas gobiernan todo lo que hay aquí:
 *
 * - **Nada mueve el saldo fuera de una transacción.** Un documento guardado
 *   cuyo asiento falló es mercadería que cambia de sitio en el papel y no en el
 *   estante.
 * - **El saldo de partida se lee dentro de la transacción y bloqueado.** Contar
 *   contra lo que decía la pantalla hace diez minutos convierte cada venta de
 *   esos diez minutos en un faltante inventado.
 */
@Injectable()
export class InventoryWriteService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly posting: InventoryPostingService,
    private readonly sequences: DocumentSequencesService,
  ) {}

  // ─── Ajuste por conteo ────────────────────────────────────────────────────

  /**
   * Registra un conteo y asienta su diferencia.
   *
   * Se guarda ya asentado, sin paso de borrador. Contar el estante y guardar el
   * papel para después es lo que hace que el ajuste corrija contra el saldo de
   * ayer; el conteo largo de varios días es otra cosa y tiene su propia tabla.
   *
   * Las líneas que no cambian nada **también se guardan**. Un conteo donde
   * cuarenta de cincuenta productos cuadraron es información: dice que se contó
   * y que estaba bien, y sin esas filas el documento parece que solo miró lo
   * que fallaba.
   */
  async createAdjustment(
    scope: TenantScope,
    userId: number,
    input: CreateAdjustmentInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    this.assertNoRepeats(
      input.lines.map((line) => line.variantUuid),
      'La misma variante viene dos veces en el conteo.',
    );

    return this.dataSource.transaction(async (manager) => {
      const branchId = await this.branchId(manager, storeId, input.branchUuid);
      const variants = await this.loadVariants(
        manager,
        storeId,
        input.lines.map((line) => line.variantUuid),
      );

      const adjustmentNumber = await this.sequences.next(
        manager,
        storeId,
        branchId,
        DocumentType.ADJUSTMENT,
        'AJ-',
      );

      const adjustment = await manager.save(
        manager.create(InventoryAdjustment, {
          uuid: uuidv4(),
          storeId,
          storeBranchId: branchId,
          adjustmentNumber,
          status: InventoryAdjustmentStatus.POSTED,
          reason: input.reason.trim(),
          notes: input.notes?.trim(),
          createdBy: userId,
          postedBy: userId,
          postedAt: new Date(),
        }),
      );

      let changed = 0;
      for (const line of input.lines) {
        const variant = variants.get(line.variantUuid) as ResolvedVariant;

        const item = await manager.save(
          manager.create(InventoryAdjustmentItem, {
            adjustmentId: adjustment.id,
            productVariantId: variant.id,
            // Se rellenan después del asiento, que es quien conoce el saldo
            // real bloqueado.
            systemQuantity: 0,
            countedQuantity: line.countedQuantity,
            differenceQuantity: 0,
            unitCost: variant.costPrice,
            reason: line.reason?.trim(),
          }),
        );

        const moved = await this.posting.postCountedAdjustment(manager, {
          storeId,
          storeBranchId: branchId,
          productVariantId: variant.id,
          countedQuantity: line.countedQuantity,
          unitCost: variant.costPrice,
          userId,
          productName: variant.name,
          adjustmentItemId: item.id,
        });

        await manager.update(InventoryAdjustmentItem, item.id, {
          systemQuantity: moved.before,
          differenceQuantity: moved.difference,
        });

        if (moved.difference !== 0) changed += 1;
      }

      return {
        status: 'ok',
        uuid: adjustment.uuid,
        message:
          changed === 0
            ? `${adjustmentNumber}: todo cuadró.`
            : `${adjustmentNumber}: se corrigieron ${changed} ${changed === 1 ? 'producto' : 'productos'}.`,
      };
    });
  }

  // ─── Traslado ─────────────────────────────────────────────────────────────

  /** Arma el traslado en borrador. Todavía no mueve nada. */
  async createTransfer(
    scope: TenantScope,
    userId: number,
    input: CreateTransferInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    if (input.sourceBranchUuid === input.destinationBranchUuid) {
      throw new BadRequestException(
        'El origen y el destino son la misma sucursal.',
      );
    }
    this.assertNoRepeats(
      input.lines.map((line) => line.variantUuid),
      'La misma variante viene dos veces en el traslado.',
    );

    return this.dataSource.transaction(async (manager) => {
      const sourceId = await this.branchId(
        manager,
        storeId,
        input.sourceBranchUuid,
      );
      const destinationId = await this.branchId(
        manager,
        storeId,
        input.destinationBranchUuid,
      );
      const variants = await this.loadVariants(
        manager,
        storeId,
        input.lines.map((line) => line.variantUuid),
      );

      const transferNumber = await this.sequences.next(
        manager,
        storeId,
        sourceId,
        DocumentType.TRANSFER,
        'TR-',
      );

      const transfer = await manager.save(
        manager.create(StockTransfer, {
          uuid: uuidv4(),
          storeId,
          sourceBranchId: sourceId,
          destinationBranchId: destinationId,
          transferNumber,
          status: InventoryTransferStatus.DRAFT,
          requestedBy: userId,
          requestedAt: new Date(),
          notes: input.notes?.trim(),
        }),
      );

      for (const line of input.lines) {
        const variant = variants.get(line.variantUuid) as ResolvedVariant;
        await manager.insert(StockTransferItem, {
          transferId: transfer.id,
          productVariantId: variant.id,
          requestedQuantity: line.quantity,
          shippedQuantity: 0,
          receivedQuantity: 0,
          unitCost: variant.costPrice,
        });
      }

      return {
        status: 'ok',
        uuid: transfer.uuid,
        message: `${transferNumber} listo para enviar.`,
      };
    });
  }

  /**
   * Envía el traslado: saca la mercadería del origen.
   *
   * A partir de aquí la mercadería **no está en ninguna de las dos sucursales**
   * hasta que se reciba, y eso es correcto: está en la carretera. Sumarla al
   * destino en este momento haría que se vendiera algo que todavía no llegó.
   */
  async shipTransfer(
    scope: TenantScope,
    userId: number,
    uuid: string,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const transfer = await this.ownedTransfer(manager, storeId, uuid);
      if (transfer.status !== InventoryTransferStatus.DRAFT) {
        throw new BadRequestException(
          `El traslado ${transfer.transferNumber} ya se había enviado.`,
        );
      }

      const allowNegative = await this.allowsNegativeStock(manager, storeId);
      const items = await manager.find(StockTransferItem, {
        where: { transferId: transfer.id },
        relations: { productVariant: { product: true } },
      });

      for (const item of items) {
        const quantity = Number(item.requestedQuantity);
        await this.posting.postTransferOut(manager, {
          storeId,
          storeBranchId: transfer.sourceBranchId,
          productVariantId: item.productVariantId,
          quantity,
          unitCost:
            item.unitCost === undefined || item.unitCost === null
              ? undefined
              : Number(item.unitCost),
          userId,
          productName: item.productVariant?.product?.name ?? 'el producto',
          transferItemId: item.id,
          allowNegative,
        });
        await manager.update(StockTransferItem, item.id, {
          shippedQuantity: quantity,
        });
      }

      await manager.update(StockTransfer, transfer.id, {
        status: InventoryTransferStatus.IN_TRANSIT,
        approvedBy: userId,
        approvedAt: new Date(),
        shippedAt: new Date(),
      });

      return {
        status: 'ok',
        uuid: transfer.uuid,
        message: `${transfer.transferNumber} salió de la sucursal de origen.`,
      };
    });
  }

  /**
   * Recibe el traslado: mete en el destino lo que de verdad llegó.
   *
   * Admite recibir menos de lo enviado. La diferencia **no se devuelve al
   * origen**: se perdió en el camino, y el libro tiene que decir eso y no otra
   * cosa. Queda como una salida del origen sin entrada en el destino, que es
   * exactamente lo que pasó, y aparece en el arqueo de inventario como merma.
   */
  async receiveTransfer(
    scope: TenantScope,
    userId: number,
    input: ReceiveTransferInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const transfer = await this.ownedTransfer(manager, storeId, input.uuid);
      if (transfer.status !== InventoryTransferStatus.IN_TRANSIT) {
        throw new BadRequestException(
          transfer.status === InventoryTransferStatus.RECEIVED
            ? `El traslado ${transfer.transferNumber} ya se había recibido.`
            : `El traslado ${transfer.transferNumber} todavía no se ha enviado.`,
        );
      }

      const items = await manager.find(StockTransferItem, {
        where: { transferId: transfer.id },
        relations: { productVariant: { product: true } },
      });
      const declared = new Map(
        (input.lines ?? []).map((line) => [
          line.variantUuid,
          line.receivedQuantity,
        ]),
      );

      let missing = 0;
      for (const item of items) {
        const shipped = Number(item.shippedQuantity);
        // Sin declaración se recibe lo enviado: es el caso corriente y pedir
        // que se teclee cada línea igual solo invita a teclear cualquier cosa.
        const received =
          declared.get(item.productVariant?.uuid ?? '') ?? shipped;

        if (received > shipped) {
          throw new BadRequestException(
            `No puede llegar más de lo que salió: se enviaron ${shipped} de ${item.productVariant?.product?.name ?? 'un producto'}.`,
          );
        }

        if (received > 0) {
          await this.posting.postTransferIn(manager, {
            storeId,
            storeBranchId: transfer.destinationBranchId,
            productVariantId: item.productVariantId,
            quantity: received,
            unitCost:
              item.unitCost === undefined || item.unitCost === null
                ? undefined
                : Number(item.unitCost),
            userId,
            productName: item.productVariant?.product?.name ?? 'el producto',
            transferItemId: item.id,
          });
        }

        await manager.update(StockTransferItem, item.id, {
          receivedQuantity: received,
        });
        if (received < shipped) missing += 1;
      }

      await manager.update(StockTransfer, transfer.id, {
        status: InventoryTransferStatus.RECEIVED,
        receivedBy: userId,
        receivedAt: new Date(),
        ...(input.notes?.trim() && { notes: input.notes.trim() }),
      });

      return {
        status: 'ok',
        uuid: transfer.uuid,
        message:
          missing === 0
            ? `${transfer.transferNumber} llegó completo.`
            : `${transfer.transferNumber} llegó con faltante en ${missing} ${missing === 1 ? 'producto' : 'productos'}.`,
      };
    });
  }

  /**
   * Cancela un traslado.
   *
   * En borrador no hay nada que deshacer. En tránsito hay que **devolver la
   * mercadería al origen**, porque salió de allí y no llegó a ninguna parte:
   * dejarla fuera de las dos sucursales sería inventar una merma que no ocurrió.
   * Recibido ya no se cancela; eso es un traslado de vuelta.
   */
  async cancelTransfer(
    scope: TenantScope,
    userId: number,
    uuid: string,
    reason: string,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    if (reason.trim().length < 4) {
      throw new BadRequestException('Escribí por qué se cancela el traslado.');
    }

    return this.dataSource.transaction(async (manager) => {
      const transfer = await this.ownedTransfer(manager, storeId, uuid);
      if (transfer.status === InventoryTransferStatus.RECEIVED) {
        throw new BadRequestException(
          'Ese traslado ya se recibió. Para deshacerlo hay que trasladar de vuelta.',
        );
      }
      if (transfer.status === InventoryTransferStatus.CANCELLED) {
        throw new BadRequestException('Ese traslado ya estaba cancelado.');
      }

      if (transfer.status === InventoryTransferStatus.IN_TRANSIT) {
        const items = await manager.find(StockTransferItem, {
          where: { transferId: transfer.id },
          relations: { productVariant: { product: true } },
        });
        for (const item of items) {
          const shipped = Number(item.shippedQuantity);
          if (shipped <= 0) continue;
          await this.posting.postTransferIn(manager, {
            storeId,
            storeBranchId: transfer.sourceBranchId,
            productVariantId: item.productVariantId,
            quantity: shipped,
            unitCost:
              item.unitCost === undefined || item.unitCost === null
                ? undefined
                : Number(item.unitCost),
            userId,
            productName: item.productVariant?.product?.name ?? 'el producto',
            transferItemId: item.id,
          });
          await manager.update(StockTransferItem, item.id, {
            shippedQuantity: 0,
          });
        }
      }

      await manager.update(StockTransfer, transfer.id, {
        status: InventoryTransferStatus.CANCELLED,
        notes: `${transfer.notes ? `${transfer.notes}\n` : ''}Cancelado: ${reason.trim()}`,
      });

      return {
        status: 'ok',
        uuid: transfer.uuid,
        message: `${transfer.transferNumber} cancelado.`,
      };
    });
  }

  // ─── Niveles de reposición ────────────────────────────────────────────────

  /**
   * Fija el mínimo y la cantidad a pedir de una variante en una sucursal.
   *
   * Crea la fila de saldo si no existe: se puede decidir el mínimo de un
   * producto que todavía no se ha movido nunca, y de hecho es cuando más
   * sentido tiene.
   */
  async setStockLevels(
    scope: TenantScope,
    input: SetStockLevelsInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const branchId = await this.branchId(manager, storeId, input.branchUuid);
      const [variant] = await this.loadVariants(manager, storeId, [
        input.variantUuid,
      ]).then((map) => [...map.values()]);

      await manager.query(
        `
        INSERT INTO inventory_balances
          (uuid, store_id, store_branch_id, product_variant_id,
           quantity, available_quantity, minimum_stock, reorder_quantity)
        VALUES ($1, $2, $3, $4, 0, 0, coalesce($5::numeric, 0), coalesce($6::numeric, 0))
        ON CONFLICT (store_branch_id, product_variant_id)
        DO UPDATE SET minimum_stock    = coalesce($5::numeric, inventory_balances.minimum_stock),
                      reorder_quantity = coalesce($6::numeric, inventory_balances.reorder_quantity),
                      updated_at       = CURRENT_TIMESTAMP
        `,
        [
          uuidv4(),
          storeId,
          branchId,
          variant.id,
          input.minimumStock ?? null,
          input.reorderQuantity ?? null,
        ],
      );

      return {
        status: 'ok',
        uuid: input.variantUuid,
        message: `Nivel de reposición guardado para ${variant.name}.`,
      };
    });
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  /**
   * Resuelve las variantes en **una consulta**, no una por línea.
   *
   * Un conteo de doscientos productos no puede costar doscientos viajes.
   */
  private async loadVariants(
    manager: EntityManager,
    storeId: number,
    uuids: string[],
  ): Promise<Map<string, ResolvedVariant>> {
    const unique = [...new Set(uuids)];
    const rows = await manager.find(ProductVariant, {
      where: { uuid: In(unique), storeId },
      relations: { product: true },
    });

    if (rows.length !== unique.length) {
      const found = new Set(rows.map((row) => row.uuid));
      const missing = unique.find((uuid) => !found.has(uuid));
      throw new NotFoundException(
        `El producto ${missing} no está en el catálogo de esta tienda.`,
      );
    }

    return new Map(
      rows.map((row) => [
        row.uuid,
        {
          id: row.id,
          uuid: row.uuid,
          name: row.name
            ? `${row.product?.name ?? ''} · ${row.name}`.trim()
            : (row.product?.name ?? row.sku),
          costPrice: Number(row.costPrice),
        },
      ]),
    );
  }

  private assertNoRepeats(uuids: string[], message: string): void {
    if (new Set(uuids).size !== uuids.length) {
      throw new BadRequestException(message);
    }
  }

  private async ownedTransfer(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<StockTransfer> {
    const transfer = await manager.findOne(StockTransfer, {
      where: { uuid, storeId },
    });
    if (!transfer) {
      throw new NotFoundException(`Traslado ${uuid} no encontrado`);
    }
    return transfer;
  }

  private async branchId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const [row] = await manager.query<Array<{ id: string }>>(
      `SELECT id FROM store_branches
        WHERE uuid = $1 AND store_id = $2 AND deleted_at IS NULL`,
      [uuid, storeId],
    );
    if (!row) throw new NotFoundException(`Sucursal ${uuid} no encontrada`);
    return Number(row.id);
  }

  private async allowsNegativeStock(
    manager: EntityManager,
    storeId: number,
  ): Promise<boolean> {
    const [row] = await manager.query<Array<{ allow: boolean | null }>>(
      `SELECT allow_negative_stock AS allow FROM store_settings WHERE store_id = $1`,
      [storeId],
    );
    return row?.allow === true;
  }

  /**
   * El inventario se escribe siempre sobre una tienda concreta.
   *
   * `storeUuid` es obligatorio en la entrada y TenantGuard ya lo verificó; si
   * faltara, es que el resolver olvidó el guard.
   */
  private singleStoreId(scope: TenantScope): number {
    if (!scope.requestedStoreId) {
      throw new BadRequestException(
        'Hace falta indicar en qué tienda se mueve el inventario.',
      );
    }
    return scope.requestedStoreId;
  }
}
