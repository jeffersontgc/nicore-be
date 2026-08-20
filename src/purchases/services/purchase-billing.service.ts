import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { CashSessionsService } from '../../cash-registers/services/cash-sessions.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { InventoryPostingService } from '../../inventory/services/inventory-posting.service';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import { SupplierAccountService } from '../../suppliers/services/supplier-account.service';
import {
  CashMovementType,
  DocumentType,
  PaymentMethodType,
  PurchasePaymentStatus,
  PurchaseReturnStatus,
  PurchaseStatus,
} from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { Purchase } from '../entities/purchase.entity';
import { PurchaseItem } from '../entities/purchase-item.entity';
import { PurchasePayment } from '../entities/purchase-payment.entity';
import { PurchaseReceipt } from '../entities/purchase-receipt.entity';
import { PurchaseReturn } from '../entities/purchase-return.entity';
import { PurchaseReturnItem } from '../entities/purchase-return-item.entity';
import {
  CreatePurchaseInvoiceInput,
  CreatePurchaseReturnInput,
  PayPurchaseInput,
} from '../dto/purchase.input';
import { PurchaseContextService } from './purchase-context.service';

/** Una forma de pago ya resuelta. */
interface ResolvedMethod {
  id: number;
  type: PaymentMethodType;
  name: string;
}

/**
 * El dinero de la compra: factura, pago y devolución.
 *
 * Separado del pedido y la recepción porque toca otras tablas y otro dominio.
 * Aquel mueve mercadería; este mueve deuda y efectivo.
 *
 * Cuatro reglas gobiernan todo lo que hay aquí:
 *
 * - **La factura crea la deuda, no la recepción.** La mercadería puede llevar
 *   una semana en la bodega antes de que llegue el papel, y hasta entonces no
 *   hay nada que pagar.
 * - **La factura no mueve inventario.** Eso ya pasó al recibir; hacerlo otra vez
 *   duplicaría la existencia.
 * - **Pagar en efectivo sale de la caja abierta.** Un pago al proveedor con
 *   billetes de la gaveta que no deja movimiento hace que el arqueo no cuadre
 *   por la noche.
 * - **La devolución baja la deuda, no la paga.** Son dos cosas distintas y el
 *   estado de cuenta las distingue.
 */
@Injectable()
export class PurchaseBillingService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly context: PurchaseContextService,
    private readonly sequences: DocumentSequencesService,
    private readonly inventory: InventoryPostingService,
    private readonly account: SupplierAccountService,
    private readonly sessions: CashSessionsService,
  ) {}

  // ─── Factura ──────────────────────────────────────────────────────────────

  /**
   * Registra la factura del proveedor.
   *
   * Todo en una transacción: la factura, sus líneas, el pago inicial, el
   * movimiento de caja y el cargo a la cuenta del proveedor. Una deuda
   * registrada cuya factura se cayó es plata que se debe sin documento que la
   * explique.
   */
  async createInvoice(
    scope: TenantScope,
    userId: number,
    input: CreatePurchaseInvoiceInput,
  ): Promise<SuccessResponse> {
    const ctx = await this.context.load(scope, input.branchUuid);
    this.context.assertNoRepeats(
      input.lines.map((line) => line.variantUuid),
      'La misma variante viene dos veces en la factura.',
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

      const receipt = input.receiptUuid
        ? await this.ownedReceipt(manager, ctx.storeId, input.receiptUuid)
        : null;
      if (receipt && receipt.supplierId !== supplier.id) {
        throw new BadRequestException(
          `${receipt.receiptNumber} es de otro proveedor.`,
        );
      }

      const priced = input.lines.map((line) => {
        const variant = variants.get(line.variantUuid)!;
        const gross = line.unitCost * line.quantity;
        const discount = line.discountAmount ?? 0;
        const tax = line.taxAmount ?? 0;
        return {
          line,
          variant,
          subtotal: this.context.round(gross - discount),
          discount: this.context.round(discount),
          tax: this.context.round(tax),
          total: this.context.round(gross - discount + tax),
        };
      });

      const subtotal = this.context.round(
        priced.reduce((sum, item) => sum + item.subtotal, 0),
      );
      const discountTotal = this.context.round(
        priced.reduce((sum, item) => sum + item.discount, 0),
      );
      const taxTotal = this.context.round(
        priced.reduce((sum, item) => sum + item.tax, 0),
      );
      const total = this.context.round(
        priced.reduce((sum, item) => sum + item.total, 0),
      );

      const paidNow = this.context.round(input.paidNow ?? 0);
      if (paidNow > total) {
        throw new BadRequestException(
          `No se puede pagar ${this.context.formatCordobas(paidNow)} de una factura de ${this.context.formatCordobas(total)}.`,
        );
      }
      const credit = this.context.round(total - paidNow);

      const purchaseNumber = await this.sequences.next(
        manager,
        ctx.storeId,
        ctx.branchId,
        DocumentType.PURCHASE_INVOICE,
        'FC-',
      );

      const purchase = await manager.save(
        manager.create(Purchase, {
          uuid: uuidv4(),
          storeId: ctx.storeId,
          storeBranchId: ctx.branchId,
          supplierId: supplier.id,
          purchaseOrderId: receipt?.purchaseOrderId,
          purchaseReceiptId: receipt?.id,
          createdBy: userId,
          purchaseNumber,
          supplierInvoiceNumber: input.supplierInvoiceNumber?.trim(),
          status: this.resolveStatus(paidNow, credit),
          purchaseDate: (input.purchaseDate ?? new Date().toISOString()).slice(
            0,
            10,
          ),
          // Sin vencimiento explícito se calcula con el plazo del proveedor: es
          // lo que ordena la lista de lo que hay que pagar esta semana, y
          // dejarlo vacío la deja sin orden.
          dueDate:
            input.dueDate?.slice(0, 10) ??
            this.addDays(input.purchaseDate, supplier.paymentTermsDays),
          currencyCode: ctx.currencyCode,
          exchangeRate: 1,
          subtotal,
          discountTotal,
          taxTotal,
          total,
          paidTotal: paidNow,
          creditAmount: credit,
          notes: input.notes?.trim(),
          postedAt: new Date(),
        }),
      );

      for (const item of priced) {
        await manager.insert(PurchaseItem, {
          uuid: uuidv4(),
          purchaseId: purchase.id,
          productVariantId: item.variant.id,
          productName: item.variant.name,
          sku: item.variant.sku,
          quantity: item.line.quantity,
          unitCost: item.line.unitCost,
          discountAmount: item.discount,
          taxAmount: item.tax,
          subtotal: item.subtotal,
          total: item.total,
        });
      }

      if (paidNow > 0) {
        await this.writePayment(manager, {
          ctx,
          purchase,
          amount: paidNow,
          methodUuid: input.paymentMethodUuid,
          userId,
          reference: input.supplierInvoiceNumber?.trim(),
        });
      }

      if (credit > 0) {
        const locked = await this.account.lockAccount(
          manager,
          ctx.storeId,
          supplier.id,
          supplier.creditLimit,
        );
        await this.account.charge(manager, {
          account: locked,
          amount: credit,
          purchaseId: purchase.id,
          userId,
          reference: purchaseNumber,
        });
      }

      return {
        status: 'ok',
        uuid: purchase.uuid,
        message:
          credit > 0
            ? `${purchaseNumber}: quedan debiéndose ${this.context.formatCordobas(credit)} a ${supplier.name}.`
            : `${purchaseNumber} registrada y pagada.`,
      };
    });
  }

  // ─── Pago ─────────────────────────────────────────────────────────────────

  /** Paga total o parcialmente una factura. */
  async pay(
    scope: TenantScope,
    userId: number,
    input: PayPurchaseInput,
  ): Promise<SuccessResponse> {
    const storeId = this.context.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const purchase = await this.ownedPurchase(manager, storeId, input.uuid);
      if (purchase.status === PurchaseStatus.CANCELLED) {
        throw new BadRequestException('Esa factura está anulada.');
      }

      const pending = this.context.round(
        Number(purchase.total) - Number(purchase.paidTotal),
      );
      if (pending <= 0) {
        throw new BadRequestException(
          `${purchase.purchaseNumber} ya está pagada.`,
        );
      }

      const amount = this.context.round(input.amount);
      if (amount > pending) {
        throw new BadRequestException(
          `Solo quedan ${this.context.formatCordobas(pending)} pendientes de ${purchase.purchaseNumber}.`,
        );
      }

      const ctx = {
        storeId,
        branchId: purchase.storeBranchId,
        currencyCode: purchase.currencyCode,
        taxEnabled: false,
      };

      await this.writePayment(manager, {
        ctx,
        purchase,
        amount,
        methodUuid: input.paymentMethodUuid,
        userId,
        reference: input.reference?.trim(),
      });

      const locked = await this.account.lockAccount(
        manager,
        storeId,
        purchase.supplierId,
      );
      await this.account.settle(manager, {
        account: locked,
        amount,
        purchaseId: purchase.id,
        userId,
        reference: purchase.purchaseNumber,
      });

      const paidTotal = this.context.round(Number(purchase.paidTotal) + amount);
      const credit = this.context.round(Number(purchase.total) - paidTotal);
      await manager.update(Purchase, purchase.id, {
        paidTotal,
        creditAmount: credit,
        status: this.resolveStatus(paidTotal, credit),
      });

      return {
        status: 'ok',
        uuid: purchase.uuid,
        message:
          credit > 0
            ? `Abonado. Quedan ${this.context.formatCordobas(credit)} de ${purchase.purchaseNumber}.`
            : `${purchase.purchaseNumber} queda pagada.`,
      };
    });
  }

  // ─── Anular ───────────────────────────────────────────────────────────────

  /**
   * Anula una factura.
   *
   * Solo si no se le pagó nada. Con pagos aplicados hay dinero que salió, y
   * borrar la factura dejaría ese egreso sin documento: eso se resuelve con una
   * devolución o una nota de crédito, no anulando el papel.
   *
   * **No devuelve la mercadería.** La entrada la hizo la recepción, que es otro
   * documento y sigue siendo cierta: la mercadería llegó.
   */
  async cancelInvoice(
    scope: TenantScope,
    userId: number,
    uuid: string,
    reason: string,
  ): Promise<SuccessResponse> {
    if (reason.trim().length < 4) {
      throw new BadRequestException('Escribí por qué se anula la factura.');
    }
    const storeId = this.context.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const purchase = await this.ownedPurchase(manager, storeId, uuid);
      if (purchase.status === PurchaseStatus.CANCELLED) {
        throw new BadRequestException('Esa factura ya estaba anulada.');
      }
      if (Number(purchase.paidTotal) > 0) {
        throw new BadRequestException(
          `${purchase.purchaseNumber} ya tiene pagos aplicados. Para deshacerla hay que registrar una devolución.`,
        );
      }

      const credit = Number(purchase.creditAmount);
      if (credit > 0) {
        const locked = await this.account.lockAccount(
          manager,
          storeId,
          purchase.supplierId,
        );
        await this.account.reverse(manager, {
          account: locked,
          amount: credit,
          purchaseId: purchase.id,
          userId,
        });
      }

      await manager.update(Purchase, purchase.id, {
        status: PurchaseStatus.CANCELLED,
        creditAmount: 0,
        cancellationReason: reason.trim(),
      });

      return {
        status: 'ok',
        uuid: purchase.uuid,
        message: `${purchase.purchaseNumber} anulada.`,
      };
    });
  }

  // ─── Devolución ───────────────────────────────────────────────────────────

  /**
   * Devuelve mercadería al proveedor.
   *
   * Saca la existencia y **baja la deuda**, no la paga: son dos cosas distintas
   * y el estado de cuenta las distingue con su propio tipo. Si al proveedor ya
   * se le había pagado, la cuenta queda a favor, que es exactamente lo que pasa
   * en la realidad hasta la siguiente compra.
   */
  async createReturn(
    scope: TenantScope,
    userId: number,
    input: CreatePurchaseReturnInput,
  ): Promise<SuccessResponse> {
    const ctx = await this.context.load(scope, input.branchUuid);
    this.context.assertNoRepeats(
      input.lines.map((line) => line.variantUuid),
      'La misma variante viene dos veces en la devolución.',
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
      const purchase = input.purchaseUuid
        ? await this.ownedPurchase(manager, ctx.storeId, input.purchaseUuid)
        : null;

      const returnNumber = await this.sequences.next(
        manager,
        ctx.storeId,
        ctx.branchId,
        DocumentType.PURCHASE_RETURN,
        'DC-',
      );

      const priced = input.lines.map((line) => {
        const variant = variants.get(line.variantUuid)!;
        const unitCost = line.unitCost ?? variant.costPrice;
        return {
          line,
          variant,
          unitCost,
          total: this.context.round(unitCost * line.quantity),
        };
      });
      const total = this.context.round(
        priced.reduce((sum, item) => sum + item.total, 0),
      );

      const doc = await manager.save(
        manager.create(PurchaseReturn, {
          uuid: uuidv4(),
          storeId: ctx.storeId,
          storeBranchId: ctx.branchId,
          supplierId: supplier.id,
          purchaseId: purchase?.id,
          returnNumber,
          status: PurchaseReturnStatus.COMPLETED,
          reason: input.reason.trim(),
          createdBy: userId,
          completedAt: new Date(),
          subtotal: total,
          taxTotal: 0,
          total,
        }),
      );

      for (const item of priced) {
        const line = await manager.save(
          manager.create(PurchaseReturnItem, {
            purchaseReturnId: doc.id,
            productVariantId: item.variant.id,
            quantity: item.line.quantity,
            unitCost: item.unitCost,
            taxAmount: 0,
            subtotal: item.total,
            total: item.total,
            reason: item.line.reason?.trim(),
          }),
        );

        await this.inventory.postPurchaseReturnOut(manager, {
          storeId: ctx.storeId,
          storeBranchId: ctx.branchId,
          productVariantId: item.variant.id,
          quantity: item.line.quantity,
          unitCost: item.unitCost,
          userId,
          productName: item.variant.name,
          returnItemId: line.id,
        });
      }

      const locked = await this.account.lockAccount(
        manager,
        ctx.storeId,
        supplier.id,
        supplier.creditLimit,
      );
      await this.account.credit(manager, {
        account: locked,
        amount: total,
        purchaseReturnId: doc.id,
        userId,
        reference: returnNumber,
      });

      return {
        status: 'ok',
        uuid: doc.uuid,
        message: `${returnNumber}: se le devolvieron ${this.context.formatCordobas(total)} a ${supplier.name}.`,
      };
    });
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  /**
   * Escribe el pago y, si fue en efectivo, lo saca de la gaveta.
   *
   * El movimiento de caja es la parte que no se puede omitir: pagarle al
   * proveedor con billetes del cajón sin registrarlo hace que el arqueo de la
   * noche salga corto y nadie sepa por qué.
   */
  private async writePayment(
    manager: EntityManager,
    input: {
      ctx: { storeId: number; branchId: number; currencyCode: string };
      purchase: Purchase;
      amount: number;
      methodUuid?: string;
      userId: number;
      reference?: string;
    },
  ): Promise<void> {
    const method = input.methodUuid
      ? await this.method(manager, input.ctx.storeId, input.methodUuid)
      : null;

    const isCash = method?.type === PaymentMethodType.CASH;
    const session = isCash
      ? await this.sessions.currentSession(
          { effectiveStoreIds: [input.ctx.storeId] } as TenantScope,
          input.userId,
        )
      : null;

    if (isCash && !session) {
      throw new BadRequestException(
        'Para pagar en efectivo hace falta una caja abierta: el dinero sale de la gaveta y tiene que quedar registrado.',
      );
    }

    const payment = await manager.save(
      manager.create(PurchasePayment, {
        uuid: uuidv4(),
        purchaseId: input.purchase.id,
        paymentMethodId: method?.id,
        cashSessionId: session?.id,
        amount: input.amount,
        currencyCode: input.ctx.currencyCode,
        reference: input.reference,
        status: PurchasePaymentStatus.COMPLETED,
        paidAt: new Date(),
        createdBy: input.userId,
      }),
    );

    if (session) {
      // `cash_movements` no tiene columna para el pago de compra, así que el
      // enlace va por la referencia: el número de la factura es lo que se busca
      // cuando el arqueo no cuadra.
      await manager.query(
        `INSERT INTO cash_movements
           (uuid, cash_session_id, movement_type, amount, reference, description, created_by)
         VALUES ($1, $2, $3, $4::numeric, $5, $6, $7)`,
        [
          uuidv4(),
          session.id,
          CashMovementType.WITHDRAWAL,
          input.amount,
          input.purchase.purchaseNumber,
          `Pago al proveedor · ${input.purchase.purchaseNumber}`,
          input.userId,
        ],
      );
    }

    void payment;
  }

  private async method(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<ResolvedMethod> {
    const [row] = await manager.query<
      Array<{ id: string; type: PaymentMethodType; name: string }>
    >(
      `SELECT id, type, name FROM payment_methods
        WHERE uuid = $1 AND store_id = $2 AND is_active = true`,
      [uuid, storeId],
    );
    if (!row) {
      throw new NotFoundException(
        `La forma de pago ${uuid} no existe o está desactivada.`,
      );
    }
    return { id: Number(row.id), type: row.type, name: row.name };
  }

  private resolveStatus(paid: number, credit: number): PurchaseStatus {
    if (credit <= 0) return PurchaseStatus.PAID;
    if (paid > 0) return PurchaseStatus.PARTIALLY_PAID;
    return PurchaseStatus.CREDIT;
  }

  /** `purchase_date + plazo`. Sin plazo, vence el mismo día. */
  private addDays(from: string | undefined, days: number): string {
    const base = from ? new Date(from) : new Date();
    base.setDate(base.getDate() + (days || 0));
    return base.toISOString().slice(0, 10);
  }

  private async ownedPurchase(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<Purchase> {
    const purchase = await manager.findOne(Purchase, {
      where: { uuid, storeId },
    });
    if (!purchase) throw new NotFoundException(`Factura ${uuid} no encontrada`);
    return purchase;
  }

  private async ownedReceipt(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<PurchaseReceipt> {
    const receipt = await manager.findOne(PurchaseReceipt, {
      where: { uuid, storeId },
    });
    if (!receipt)
      throw new NotFoundException(`Recepción ${uuid} no encontrada`);
    return receipt;
  }
}
