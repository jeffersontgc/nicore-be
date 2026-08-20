import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { InventoryPostingService } from '../../inventory/services/inventory-posting.service';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import {
  DocumentType,
  PurchaseOrderStatus,
  PurchaseReceiptStatus,
} from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { ProductCostHistory } from '../../products/entities/product-cost-history.entity';
import { PurchaseOrder } from '../entities/purchase-order.entity';
import { PurchaseOrderItem } from '../entities/purchase-order-item.entity';
import { PurchaseReceipt } from '../entities/purchase-receipt.entity';
import { PurchaseReceiptItem } from '../entities/purchase-receipt-item.entity';
import {
  CreatePurchaseOrderInput,
  ReceivePurchaseInput,
} from '../dto/purchase.input';
import { PurchaseContextService } from './purchase-context.service';

/**
 * El pedido y la entrada de mercadería.
 *
 * Son las dos primeras patas de la compra y van juntas porque comparten toda la
 * mecánica: resolver el proveedor, resolver las variantes y numerar el
 * documento. Lo que sigue —la factura, el pago y la devolución— es dinero y
 * vive en otro servicio.
 *
 * La regla que ordena las tres piezas:
 *
 * - **El pedido no mueve nada.** Es una intención.
 * - **La recepción mueve el inventario y el costo.** La mercadería entra cuando
 *   llega, no cuando llega el papel.
 * - **La factura crea la deuda.** Se debe cuando hay factura, no cuando hay caja
 *   en la bodega.
 */
@Injectable()
export class PurchaseOrdersService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly context: PurchaseContextService,
    private readonly sequences: DocumentSequencesService,
    private readonly inventory: InventoryPostingService,
  ) {}

  // ─── Pedido ───────────────────────────────────────────────────────────────

  async createOrder(
    scope: TenantScope,
    userId: number,
    input: CreatePurchaseOrderInput,
  ): Promise<SuccessResponse> {
    const ctx = await this.context.load(scope, input.branchUuid);
    this.context.assertNoRepeats(
      input.lines.map((line) => line.variantUuid),
      'La misma variante viene dos veces en el pedido.',
    );

    return this.dataSource.transaction(async (manager) => {
      const supplier = await this.context.supplier(
        manager,
        ctx.storeId,
        input.supplierUuid,
      );
      const variants = await this.context.variants(
        manager,
        ctx.storeId,
        input.lines.map((line) => line.variantUuid),
      );

      const orderNumber = await this.sequences.next(
        manager,
        ctx.storeId,
        ctx.branchId,
        DocumentType.PURCHASE_ORDER,
        'OC-',
      );

      const lines = input.lines.map((line) => {
        const variant = variants.get(line.variantUuid)!;
        const unitCost = line.unitCost ?? variant.costPrice;
        return { line, variant, unitCost, total: unitCost * line.quantity };
      });
      const subtotal = this.context.round(
        lines.reduce((sum, item) => sum + item.total, 0),
      );

      const order = await manager.save(
        manager.create(PurchaseOrder, {
          uuid: uuidv4(),
          storeId: ctx.storeId,
          storeBranchId: ctx.branchId,
          supplierId: supplier.id,
          createdBy: userId,
          orderNumber,
          status: PurchaseOrderStatus.DRAFT,
          orderDate: new Date().toISOString().slice(0, 10),
          expectedDate: input.expectedDate?.slice(0, 10),
          supplierReference: input.supplierReference?.trim(),
          currencyCode: ctx.currencyCode,
          exchangeRate: 1,
          subtotal,
          discountTotal: 0,
          taxTotal: 0,
          total: subtotal,
          notes: input.notes?.trim(),
        }),
      );

      for (const item of lines) {
        await manager.insert(PurchaseOrderItem, {
          uuid: uuidv4(),
          purchaseOrderId: order.id,
          productVariantId: item.variant.id,
          productName: item.variant.name,
          sku: item.variant.sku,
          orderedQuantity: item.line.quantity,
          receivedQuantity: 0,
          unitCost: item.unitCost,
          discountAmount: 0,
          taxAmount: 0,
          subtotal: this.context.round(item.total),
          total: this.context.round(item.total),
        });
      }

      return {
        status: 'ok',
        uuid: order.uuid,
        message: `${orderNumber} listo para enviar a ${supplier.name}.`,
      };
    });
  }

  /**
   * Marca el pedido como enviado al proveedor.
   *
   * No manda ningún correo: registra que ya se pidió. Es la diferencia entre la
   * lista que alguien está armando y el pedido por el que se puede reclamar.
   */
  async sendOrder(scope: TenantScope, uuid: string): Promise<SuccessResponse> {
    return this.changeOrderStatus(scope, uuid, {
      from: [PurchaseOrderStatus.DRAFT],
      to: PurchaseOrderStatus.SENT,
      message: 'enviado al proveedor',
    });
  }

  /** El proveedor confirmó que lo va a surtir. */
  async confirmOrder(
    scope: TenantScope,
    userId: number,
    uuid: string,
  ): Promise<SuccessResponse> {
    return this.changeOrderStatus(scope, uuid, {
      from: [PurchaseOrderStatus.DRAFT, PurchaseOrderStatus.SENT],
      to: PurchaseOrderStatus.CONFIRMED,
      message: 'confirmado por el proveedor',
      userId,
    });
  }

  /**
   * Cierra un pedido que ya no va a completarse.
   *
   * Distinto de cancelarlo: cerrar es "llegó lo que llegó y no esperamos más",
   * y se usa cuando el proveedor surtió de menos. Cancelar es "no llegó nada".
   */
  async closeOrder(scope: TenantScope, uuid: string): Promise<SuccessResponse> {
    return this.changeOrderStatus(scope, uuid, {
      from: [
        PurchaseOrderStatus.SENT,
        PurchaseOrderStatus.CONFIRMED,
        PurchaseOrderStatus.PARTIALLY_RECEIVED,
      ],
      to: PurchaseOrderStatus.CLOSED,
      message: 'cerrado sin completar',
    });
  }

  /**
   * Cancela un pedido.
   *
   * Solo si no llegó nada. Con mercadería ya recibida no se puede deshacer el
   * pedido sin dejar esa entrada sin documento que la explique; para eso está
   * cerrarlo.
   */
  async cancelOrder(
    scope: TenantScope,
    uuid: string,
    reason: string,
  ): Promise<SuccessResponse> {
    if (reason.trim().length < 4) {
      throw new BadRequestException('Escribí por qué se cancela el pedido.');
    }

    const storeId = this.context.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const order = await this.ownedOrder(manager, storeId, uuid);
      if (
        order.status === PurchaseOrderStatus.RECEIVED ||
        order.status === PurchaseOrderStatus.PARTIALLY_RECEIVED
      ) {
        throw new BadRequestException(
          `De ${order.orderNumber} ya llegó mercadería. Cerralo en vez de cancelarlo.`,
        );
      }
      if (order.status === PurchaseOrderStatus.CANCELLED) {
        throw new BadRequestException('Ese pedido ya estaba cancelado.');
      }

      await manager.update(PurchaseOrder, order.id, {
        status: PurchaseOrderStatus.CANCELLED,
        notes: `${order.notes ? `${order.notes}\n` : ''}Cancelado: ${reason.trim()}`,
      });

      return {
        status: 'ok',
        uuid: order.uuid,
        message: `${order.orderNumber} cancelado.`,
      };
    });
  }

  // ─── Recepción ────────────────────────────────────────────────────────────

  /**
   * Recibe mercadería: la mete al inventario y actualiza el costo.
   *
   * Va en una transacción porque toca cuatro cosas —recepción, líneas, saldos y
   * costos— y a medias no sirve: una recepción guardada sin su asiento es
   * mercadería que está en la bodega y no en el sistema.
   *
   * **Puede venir sin pedido.** Media compra de pulpería es alguien que llega
   * con la camioneta sin que nadie haya pedido nada, y exigir un pedido previo
   * obliga a inventarlo después, que es peor que no tenerlo.
   */
  async receive(
    scope: TenantScope,
    userId: number,
    input: ReceivePurchaseInput,
  ): Promise<SuccessResponse> {
    const ctx = await this.context.load(scope, input.branchUuid);
    this.context.assertNoRepeats(
      input.lines.map((line) => line.variantUuid),
      'La misma variante viene dos veces en la recepción.',
    );
    const received = input.lines.filter((line) => line.quantity > 0);
    if (received.length === 0) {
      throw new BadRequestException(
        'No llegó nada: al menos una línea tiene que traer cantidad.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const supplier = await this.context.supplier(
        manager,
        ctx.storeId,
        input.supplierUuid,
      );
      const variants = await this.context.variants(
        manager,
        ctx.storeId,
        received.map((line) => line.variantUuid),
      );

      const order = input.orderUuid
        ? await this.ownedOrder(manager, ctx.storeId, input.orderUuid)
        : null;
      if (order && order.supplierId !== supplier.id) {
        throw new BadRequestException(
          `${order.orderNumber} es de otro proveedor.`,
        );
      }
      if (
        order &&
        (order.status === PurchaseOrderStatus.CANCELLED ||
          order.status === PurchaseOrderStatus.CLOSED)
      ) {
        throw new BadRequestException(
          `${order.orderNumber} está ${order.status === PurchaseOrderStatus.CANCELLED ? 'cancelado' : 'cerrado'}.`,
        );
      }

      const receiptNumber = await this.sequences.next(
        manager,
        ctx.storeId,
        ctx.branchId,
        DocumentType.PURCHASE_RECEIPT,
        'RC-',
      );

      const receipt = await manager.save(
        manager.create(PurchaseReceipt, {
          uuid: uuidv4(),
          storeId: ctx.storeId,
          storeBranchId: ctx.branchId,
          supplierId: supplier.id,
          purchaseOrderId: order?.id,
          receiptNumber,
          status: PurchaseReceiptStatus.RECEIVED,
          supplierDeliveryReference: input.deliveryReference?.trim(),
          receivedBy: userId,
          receivedAt: new Date(),
          notes: input.notes?.trim(),
        }),
      );

      const orderItems = order
        ? await manager.find(PurchaseOrderItem, {
            where: { purchaseOrderId: order.id },
          })
        : [];

      for (const line of received) {
        const variant = variants.get(line.variantUuid)!;
        // Los dos lados se convierten a número: `product_variant_id` es
        // `bigint` y TypeORM lo entrega como texto, así que comparar con `===`
        // sin convertir da siempre falso — y la línea del pedido nunca se
        // marcaría como recibida.
        const orderItem = orderItems.find(
          (item) => Number(item.productVariantId) === Number(variant.id),
        );

        const item = await manager.save(
          manager.create(PurchaseReceiptItem, {
            purchaseReceiptId: receipt.id,
            purchaseOrderItemId: orderItem?.id,
            productVariantId: variant.id,
            receivedQuantity: line.quantity,
            unitCost: line.unitCost,
            batchNumber: line.batchNumber?.trim(),
            expirationDate: line.expirationDate?.slice(0, 10),
            notes: line.notes?.trim(),
          }),
        );

        await this.inventory.postPurchaseIn(manager, {
          storeId: ctx.storeId,
          storeBranchId: ctx.branchId,
          productVariantId: variant.id,
          quantity: line.quantity,
          unitCost: line.unitCost,
          userId,
          productName: variant.name,
          receiptItemId: item.id,
        });

        if (orderItem) {
          await manager.update(PurchaseOrderItem, orderItem.id, {
            receivedQuantity:
              Number(orderItem.receivedQuantity) + line.quantity,
          });
        }

        await this.updateCost(manager, {
          storeId: ctx.storeId,
          variantId: variant.id,
          previousCost: variant.costPrice,
          newCost: line.unitCost,
          currencyCode: ctx.currencyCode,
          userId,
          reference: receiptNumber,
          writeToCatalog: input.updateCatalogCost !== false,
        });
      }

      if (order) await this.advanceOrder(manager, order.id);

      return {
        status: 'ok',
        uuid: receipt.uuid,
        message: `${receiptNumber}: entraron ${received.length} ${received.length === 1 ? 'producto' : 'productos'}.`,
      };
    });
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  /**
   * Guarda el costo nuevo y su histórico.
   *
   * El histórico se escribe **siempre que el costo cambie**, aunque no se toque
   * el catálogo: es lo que permite contestar "¿a cómo lo compraba en marzo?"
   * seis meses después, y sin él esa pregunta no tiene dónde mirarse.
   */
  private async updateCost(
    manager: EntityManager,
    input: {
      storeId: number;
      variantId: number;
      previousCost: number;
      newCost: number;
      currencyCode: string;
      userId: number;
      reference: string;
      writeToCatalog: boolean;
    },
  ): Promise<void> {
    if (input.newCost === input.previousCost) return;

    await manager.insert(ProductCostHistory, {
      uuid: uuidv4(),
      storeId: input.storeId,
      productVariantId: input.variantId,
      oldCost: input.previousCost,
      newCost: input.newCost,
      currencyCode: input.currencyCode,
      effectiveFrom: new Date(),
      sourceType: 'PURCHASE',
      sourceId: input.reference,
      reason: `Recepción ${input.reference}`,
      createdBy: input.userId,
    });

    if (input.writeToCatalog) {
      await manager.update(ProductVariant, input.variantId, {
        costPrice: input.newCost,
      });
    }
  }

  /**
   * Mueve el pedido según lo que ya llegó.
   *
   * Se recalcula desde las líneas y no se incrementa a mano: con tres
   * recepciones parciales, llevar el estado por pasos deja el pedido en
   * "parcial" para siempre si una de ellas se descontó mal.
   */
  private async advanceOrder(
    manager: EntityManager,
    orderId: number,
  ): Promise<void> {
    const [row] = await manager.query<
      Array<{ pending: string; received: string }>
    >(
      `SELECT count(*) FILTER (WHERE received_quantity < ordered_quantity) AS pending,
              count(*) FILTER (WHERE received_quantity > 0)                AS received
         FROM purchase_order_items
        WHERE purchase_order_id = $1`,
      [orderId],
    );

    const pending = Number(row.pending);
    const received = Number(row.received);

    await manager.update(PurchaseOrder, orderId, {
      status:
        pending === 0
          ? PurchaseOrderStatus.RECEIVED
          : received > 0
            ? PurchaseOrderStatus.PARTIALLY_RECEIVED
            : PurchaseOrderStatus.CONFIRMED,
    });
  }

  private async changeOrderStatus(
    scope: TenantScope,
    uuid: string,
    change: {
      from: PurchaseOrderStatus[];
      to: PurchaseOrderStatus;
      message: string;
      userId?: number;
    },
  ): Promise<SuccessResponse> {
    const storeId = this.context.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const order = await this.ownedOrder(manager, storeId, uuid);
      if (!change.from.includes(order.status)) {
        throw new BadRequestException(
          `${order.orderNumber} no se puede pasar a ese estado desde donde está.`,
        );
      }

      await manager.update(PurchaseOrder, order.id, {
        status: change.to,
        ...(change.userId && {
          approvedBy: change.userId,
          approvedAt: new Date(),
        }),
      });

      return {
        status: 'ok',
        uuid: order.uuid,
        message: `${order.orderNumber} ${change.message}.`,
      };
    });
  }

  private async ownedOrder(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<PurchaseOrder> {
    const order = await manager.findOne(PurchaseOrder, {
      where: { uuid, storeId: In([storeId]) },
    });
    if (!order) throw new NotFoundException(`Pedido ${uuid} no encontrado`);
    return order;
  }
}
