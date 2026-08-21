import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { CashSessionsService } from '../../cash-registers/services/cash-sessions.service';
import { CashMovement } from '../../cash-registers/entities/cash-movement.entity';
import { CustomerCreditService } from '../../customers/services/customer-credit.service';
import { InventoryPostingService } from '../../inventory/services/inventory-posting.service';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import {
  CashMovementType,
  DocumentType,
  PaymentMethodType,
  RefundStatus,
  ReturnStatus,
  SaleStatus,
} from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { CreateSaleReturnInput } from '../dto/sale-return.input';
import { SaleReturnItem } from '../entities/sale-return-item.entity';
import { SaleReturnPayment } from '../entities/sale-return-payment.entity';
import { SaleReturn } from '../entities/sale-return.entity';

/** Céntimos: dos `numeric(15,2)` se comparan en enteros, nunca en flotantes. */
const cents = (value: number): number => Math.round(value * 100);
const money = (value: number): number => Math.round(value * 100) / 100;
const num = (value: unknown): number => Number(value ?? 0);

interface SaleRow {
  id: string;
  store_branch_id: string;
  customer_id: string | null;
  sale_number: string;
  status: string;
  total: string;
  paid_total: string;
  credit_amount: string;
}

interface ItemRow {
  id: string;
  uuid: string;
  product_variant_id: string;
  product_name: string;
  quantity: string;
  unit_price: string;
  discount_amount: string;
  tax_amount: string;
  subtotal: string;
  total: string;
  cost_price_snapshot: string | null;
  devuelto: string;
}

/**
 * Devoluciones de venta.
 *
 * ## Por qué existe
 *
 * Cinco sitios del sistema **leían** `sale_returns` —el motor de asientos, el
 * descuento de comisión por devolución, las vistas de comisiones y los informes
 * de la tienda— y **ninguno la escribía**. El resultado: el ajuste de comisión en
 * contra no podía dispararse nunca, el origen `SALE_RETURN` siempre encontraba
 * cero y la columna de devoluciones de los informes siempre marcaba cero. Todo
 * el camino de abajo estaba construido esperando esta pieza.
 *
 * ## Devolver no es anular
 *
 * `cancelSale` deshace la venta entera, el mismo día, dentro del turno en que se
 * cobró, y la deja como si no hubiera pasado. Devolver es **un hecho nuevo**: el
 * cliente vuelve el jueves con dos de los cinco tubos, la venta del lunes sigue
 * existiendo y lo que se emite es una nota de crédito. De ahí que sea parcial,
 * acumulable y con su propio documento.
 *
 * ## Las cuatro decisiones
 *
 * **Se devuelve una línea de la venta, no una variante.** El mismo martillo puede
 * estar en dos líneas a precios distintos —una con descuento y otra sin él— y con
 * la variante no habría forma de saber a qué precio vuelve.
 *
 * **El importe se prorratea de la línea original, no se recalcula.** Si el
 * martillo se vendió con un descuento de 30 sobre tres unidades y vuelve una, la
 * devolución lleva 10 de descuento. Recalcular con el precio de hoy devolvería
 * una cifra que el cliente no pagó.
 *
 * **Primero baja la deuda, después sale la plata.** En una venta al fiado que
 * sigue debiendo, devolver mercadería reduce lo que el cliente debe; entregarle
 * efectivo mientras sigue debiendo sería pagarle por algo que no ha pagado.
 *
 * **Devolver efectivo exige una caja abierta.** La plata sale de la gaveta y
 * tiene que quedar registrada, o el arqueo cierra con un faltante que nadie
 * puede explicar. Es la misma regla que rige cobrar, pagar un gasto y liquidar
 * una comisión.
 *
 * ## Lo que no hace
 *
 * No toca las comisiones. No hace falta: el motor las recalcula sobre lo cobrado
 * **menos lo devuelto**, así que el siguiente barrido escribe el ajuste en
 * contra por su cuenta. Descontarlas aquí sería tener la regla en dos sitios.
 */
@Injectable()
export class SaleReturnsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly inventory: InventoryPostingService,
    private readonly credit: CustomerCreditService,
    private readonly sessions: CashSessionsService,
    private readonly sequences: DocumentSequencesService,
  ) {}

  async create(
    scope: TenantScope,
    userId: number,
    input: CreateSaleReturnInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    this.assertNoRepeats(input.lines.map((line) => line.saleItemUuid));

    return this.dataSource.transaction(async (manager) => {
      const sale = await this.loadSale(manager, storeId, input.saleUuid);
      const items = await this.loadItems(
        manager,
        Number(sale.id),
        input.lines.map((line) => line.saleItemUuid),
      );

      // ─── Lo que vuelve, línea por línea ────────────────────────────────────

      const returning = input.lines.map((line) => {
        const item = items.get(line.saleItemUuid);
        if (!item) {
          throw new NotFoundException(
            `La línea ${line.saleItemUuid} no es de la venta ${sale.sale_number}.`,
          );
        }

        const sold = num(item.quantity);
        const already = num(item.devuelto);
        const left = money(sold - already);

        if (cents(line.quantity) > cents(left)) {
          throw new ConflictException(
            already > 0
              ? `De ${item.product_name} se vendieron ${sold} y ya se devolvieron ${already}: quedan ${left}.`
              : `De ${item.product_name} solo se vendieron ${sold}.`,
          );
        }

        // El prorrateo: la parte que vuelve, de lo que se cobró de verdad.
        const share = line.quantity / sold;
        return {
          item,
          quantity: line.quantity,
          unitPrice: num(item.unit_price),
          discount: money(num(item.discount_amount) * share),
          tax: money(num(item.tax_amount) * share),
          subtotal: money(num(item.subtotal) * share),
          total: money(num(item.total) * share),
          unitCost: item.cost_price_snapshot
            ? num(item.cost_price_snapshot)
            : undefined,
        };
      });

      const totals = returning.reduce(
        (acc, line) => ({
          subtotal: acc.subtotal + line.subtotal,
          discount: acc.discount + line.discount,
          tax: acc.tax + line.tax,
          total: acc.total + line.total,
        }),
        { subtotal: 0, discount: 0, tax: 0, total: 0 },
      );

      if (cents(totals.total) <= 0) {
        throw new BadRequestException(
          'La devolución quedaría en cero. Revisá las cantidades.',
        );
      }

      // ─── El documento ──────────────────────────────────────────────────────

      const branchId = Number(sale.store_branch_id);
      const returnNumber = await this.sequences.next(
        manager,
        storeId,
        branchId,
        DocumentType.CREDIT_NOTE,
        'NC-',
      );

      const document = await manager.save(
        manager.create(SaleReturn, {
          uuid: uuidv4(),
          storeId,
          storeBranchId: branchId,
          saleId: Number(sale.id),
          customerId: sale.customer_id ? Number(sale.customer_id) : undefined,
          createdBy: userId,
          returnNumber,
          status: ReturnStatus.COMPLETED,
          subtotal: money(totals.subtotal),
          discountTotal: money(totals.discount),
          taxTotal: money(totals.tax),
          total: money(totals.total),
          reason: input.reason.trim(),
        }),
      );

      // ─── La mercadería vuelve ──────────────────────────────────────────────

      for (const line of returning) {
        await manager.save(
          manager.create(SaleReturnItem, {
            returnId: document.id,
            saleItemId: Number(line.item.id),
            productVariantId: Number(line.item.product_variant_id),
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            discountAmount: line.discount,
            taxAmount: line.tax,
            subtotal: line.subtotal,
            total: line.total,
          }),
        );

        await this.inventory.postSaleReturn(manager, {
          storeId,
          storeBranchId: branchId,
          productVariantId: Number(line.item.product_variant_id),
          quantity: line.quantity,
          unitCost: line.unitCost,
          userId,
          productName: line.item.product_name,
          saleItemId: Number(line.item.id),
        });
      }

      // ─── Primero la deuda, después la plata ────────────────────────────────
      //
      // Lo que el cliente todavía debe de esta venta se baja antes de devolverle
      // un córdoba: entregarle efectivo mientras sigue debiendo sería pagarle
      // por algo que no pagó. Lo que sobre, si sobra, se le devuelve.

      const owed = await this.owedOnSale(manager, Number(sale.id));
      const againstDebt = Math.min(money(totals.total), owed);
      const toRefund = money(totals.total - againstDebt);

      if (cents(againstDebt) > 0 && sale.customer_id) {
        const account = await this.credit.lockAccount(
          manager,
          storeId,
          Number(sale.customer_id),
          0,
        );
        await this.credit.reverse(manager, {
          account,
          storeBranchId: branchId,
          amount: againstDebt,
          saleId: Number(sale.id),
          userId,
          notes: `Devolución ${returnNumber}`,
        });
      }

      let refundedInCash = 0;

      if (cents(toRefund) > 0) {
        if (!input.refundMethodUuid) {
          throw new BadRequestException(
            `Quedan ${toRefund.toFixed(2)} por devolverle al cliente: decí con qué se le devuelve.`,
          );
        }

        const method = await this.loadMethod(
          manager,
          storeId,
          input.refundMethodUuid,
        );

        const payment = await manager.save(
          manager.create(SaleReturnPayment, {
            uuid: uuidv4(),
            returnId: document.id,
            paymentMethodId: method.id,
            amount: toRefund,
            reference: input.reference?.trim(),
            status: RefundStatus.COMPLETED,
            refundedAt: new Date(),
          }),
        );

        // Si sale de la gaveta, tiene que quedar en el libro de la gaveta —y no
        // puede salir más de lo que hay dentro. La comprobación la hace el
        // módulo de caja, que es de quien es la regla: la misma que frena un
        // retiro del dueño por encima del saldo.
        if (String(method.type) === String(PaymentMethodType.CASH)) {
          const session = await this.sessions.requireOpenSession(scope, userId);
          await this.sessions.assertDrawerHas(manager, session.id, toRefund);

          await manager.save(
            manager.create(CashMovement, {
              uuid: uuidv4(),
              cashSessionId: session.id,
              movementType: CashMovementType.REFUND,
              amount: toRefund,
              saleReturnPaymentId: payment.id,
              reference: returnNumber,
              description: `Devolución de ${sale.sale_number}`,
              createdBy: userId,
            }),
          );

          refundedInCash = toRefund;
        }
      }

      // ─── El estado de la venta ─────────────────────────────────────────────
      //
      // **No se anula nunca.** La venta ocurrió y su número sigue siendo parte de
      // la serie; lo que cambia es que quedó devuelta, entera o en parte. Anularla
      // la sacaría de los informes del día en que se hizo, y ese día se vendió.

      const returnedSoFar = await this.returnedTotal(manager, Number(sale.id));
      await manager.query(
        `UPDATE sales SET status = $2::sale_status,
                          updated_at = CURRENT_TIMESTAMP
          WHERE id = $1`,
        [
          Number(sale.id),
          cents(returnedSoFar) >= cents(num(sale.total))
            ? SaleStatus.REFUNDED
            : SaleStatus.PARTIALLY_REFUNDED,
        ],
      );

      return {
        status: 'ok',
        uuid: document.uuid,
        message: this.describe({
          returnNumber,
          total: money(totals.total),
          againstDebt,
          refundedInCash,
          toRefund,
        }),
      };
    });
  }

  // ─── Ayudas ───────────────────────────────────────────────────────────────

  /**
   * El mensaje dice **a dónde fue la plata**, no "listo".
   *
   * Es lo que el vendedor tiene que poder repetirle al cliente que está enfrente:
   * si se le bajó la deuda, si se le dio efectivo, o las dos cosas.
   */
  private describe(input: {
    returnNumber: string;
    total: number;
    againstDebt: number;
    refundedInCash: number;
    toRefund: number;
  }): string {
    const partes: string[] = [];
    if (cents(input.againstDebt) > 0) {
      partes.push(`${input.againstDebt.toFixed(2)} bajaron la deuda`);
    }
    if (cents(input.refundedInCash) > 0) {
      partes.push(`${input.refundedInCash.toFixed(2)} salieron de la caja`);
    } else if (cents(input.toRefund) > 0) {
      partes.push(`${input.toRefund.toFixed(2)} se le devolvieron`);
    }

    return `${input.returnNumber} por ${input.total.toFixed(2)}: ${partes.join(' y ')}.`;
  }

  private singleStoreId(scope: TenantScope): number {
    const [storeId] = scope.effectiveStoreIds;
    if (!storeId || scope.effectiveStoreIds.length > 1) {
      throw new BadRequestException(
        'Elegí una tienda para registrar la devolución.',
      );
    }
    return storeId;
  }

  private assertNoRepeats(uuids: string[]): void {
    if (new Set(uuids).size !== uuids.length) {
      throw new BadRequestException(
        'La misma línea de la venta viene dos veces. Sumá las cantidades en una sola.',
      );
    }
  }

  private async loadSale(
    manager: EntityManager,
    storeId: number,
    saleUuid: string,
  ): Promise<SaleRow> {
    const [sale] = await manager.query<SaleRow[]>(
      `SELECT id::text, store_branch_id::text, customer_id::text, sale_number,
              status::text, total::text, paid_total::text, credit_amount::text
         FROM sales
        WHERE uuid = $1::uuid AND store_id = $2
        FOR UPDATE`,
      [saleUuid, storeId],
    );

    if (!sale) throw new NotFoundException('Esa venta no existe.');

    if (String(sale.status) === String(SaleStatus.CANCELLED)) {
      throw new ConflictException(
        'Esa venta está anulada: no hay nada que devolver.',
      );
    }
    if (String(sale.status) === String(SaleStatus.DRAFT)) {
      throw new ConflictException(
        'Esa venta está pausada, todavía no se cobró.',
      );
    }

    return sale;
  }

  /**
   * Las líneas pedidas, con **cuánto se devolvió ya de cada una**.
   *
   * El acumulado va en la misma consulta y no en una comprobación aparte: entre
   * leer "quedan tres" y escribir la devolución cabe otra petición devolviendo
   * las mismas tres, y el inventario terminaría con seis martillos que solo se
   * vendieron una vez. La venta va bloqueada con `FOR UPDATE` desde `loadSale`.
   */
  private async loadItems(
    manager: EntityManager,
    saleId: number,
    uuids: string[],
  ): Promise<Map<string, ItemRow>> {
    const rows = await manager.query<ItemRow[]>(
      `SELECT si.id::text, si.uuid::text, si.product_variant_id::text,
              si.product_name, si.quantity::text, si.unit_price::text,
              si.discount_amount::text, si.tax_amount::text, si.subtotal::text,
              si.total::text, si.cost_price_snapshot::text,
              coalesce((
                SELECT sum(ri.quantity)
                  FROM sale_return_items ri
                  JOIN sale_returns r ON r.id = ri.return_id
                 WHERE ri.sale_item_id = si.id AND r.status = 'COMPLETED'
              ), 0)::text AS devuelto
         FROM sale_items si
        WHERE si.sale_id = $1 AND si.uuid = ANY($2::uuid[])`,
      [saleId, uuids],
    );

    return new Map(rows.map((row) => [row.uuid, row]));
  }

  /** Lo que el cliente todavía debe **de esta venta**, con atribución FIFO. */
  private async owedOnSale(
    manager: EntityManager,
    saleId: number,
  ): Promise<number> {
    const [row] = await manager.query<{ pendiente: string }[]>(
      `SELECT coalesce(greatest(0, least(t.amount,
                acc.current_balance - coalesce((
                  SELECT sum(n.amount) FROM customer_credit_transactions n
                   WHERE n.credit_account_id = t.credit_account_id
                     AND n.transaction_type = 'CHARGE'
                     AND (n.created_at, n.id) > (t.created_at, t.id)
                ), 0))), 0)::text AS pendiente
         FROM customer_credit_transactions t
         JOIN customer_credit_accounts acc ON acc.id = t.credit_account_id
        WHERE t.transaction_type = 'CHARGE' AND t.sale_id = $1
        ORDER BY t.id DESC
        LIMIT 1`,
      [saleId],
    );

    return num(row?.pendiente);
  }

  /** Lo devuelto de esta venta hasta ahora, incluida la que se acaba de escribir. */
  private async returnedTotal(
    manager: EntityManager,
    saleId: number,
  ): Promise<number> {
    const [row] = await manager.query<{ total: string }[]>(
      `SELECT coalesce(sum(total), 0)::text AS total
         FROM sale_returns
        WHERE sale_id = $1 AND status = 'COMPLETED'`,
      [saleId],
    );
    return num(row?.total);
  }

  private async loadMethod(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<{ id: number; type: string }> {
    const [method] = await manager.query<{ id: string; type: string }[]>(
      `SELECT id::text, type::text
         FROM payment_methods
        WHERE uuid = $1::uuid AND store_id = $2 AND is_active`,
      [uuid, storeId],
    );

    if (!method) {
      throw new NotFoundException('Ese método de pago no existe en la tienda.');
    }
    return { id: Number(method.id), type: method.type };
  }
}
