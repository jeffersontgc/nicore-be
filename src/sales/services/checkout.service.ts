import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { PostingService } from '../../accounting/services/posting.service';
import { CashRegisterSession } from '../../cash-registers/entities/cash-register-session.entity';
import { CashSessionsService } from '../../cash-registers/services/cash-sessions.service';
import { CustomerCreditService } from '../../customers/services/customer-credit.service';
import { InventoryPostingService } from '../../inventory/services/inventory-posting.service';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import {
  CashMovementType,
  CashSessionStatus,
  DiscountType,
  DocumentType,
  PaymentMethodType,
  PaymentStatus,
  SaleSource,
  SaleStatus,
  TaxClassification,
} from '../../utils/enums';
import { RUC_FORMAT_MESSAGE, isValidRuc, normalizeRuc } from '../../utils/ruc';
import { Sale } from '../entities/sale.entity';
import { SaleDiscount } from '../entities/sale-discount.entity';
import { SaleItem } from '../entities/sale-item.entity';
import { SaleItemTax } from '../entities/sale-item-tax.entity';
import { SalePayment } from '../entities/sale-payment.entity';
import { CancelSaleInput, CreateSaleInput } from '../dto/create-sale.input';
import { SalePreview } from '../models/sale-preview';
import { SaleReceipt } from '../models/sale-receipt';
import { InvoiceIssuerService } from './invoice-issuer.service';

/** Redondeo a dos decimales, que es como se guarda el dinero. */
const money = (value: number): number => Math.round(value * 100) / 100;

const CUSTOMER_TAX_ID_REQUIRES_NAME =
  'Para registrar el RUC del cliente hace falta su nombre o razón social.';
const INVOICE_CANCEL_SAME_DAY_ONLY =
  'Una factura de otro día no se anula: registrá una devolución, que emite la nota de crédito.';

/** Copia del cliente que se escribe en la venta (snapshot fiscal). */
interface CustomerSnapshot {
  taxId: string | null;
  name: string | null;
}

/** Contexto de la tienda que hace falta para calcular una venta. */
interface SaleContext {
  storeId: number;
  branchId: number;
  currencyCode: string;
  taxEnabled: boolean;
  allowNegativeStock: boolean;
  allowCreditSales: boolean;
  defaultCreditLimit: number;
}

/** Una variante con lo que se necesita para cobrarla. */
interface Variant {
  id: number;
  uuid: string;
  sku: string;
  name: string;
  basePrice: number;
  costPrice: number;
  /** Suma de tasas inclusivas y exclusivas ya resuelta. */
  taxes: Array<{
    id: number;
    name: string;
    rate: number;
    inclusive: boolean;
    classification: TaxClassification;
  }>;
}

/** Una línea ya calculada, lista para escribirse. */
interface PricedLine {
  variant: Variant;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  subtotal: number;
  taxAmount: number;
  total: number;
  taxes: Array<{
    taxId: number;
    name: string;
    rate: number;
    classification: TaxClassification;
    amount: number;
  }>;
}

/** Un pago ya resuelto contra el catálogo de formas de pago de la tienda. */
interface ResolvedPayment {
  id: number;
  type: PaymentMethodType;
  amount: number;
  reference?: string;
}

/**
 * El cobro.
 *
 * Es la única operación del sistema que toca cinco tablas de dominios distintos
 * a la vez —venta, inventario, caja, fiado y numeración— y **todas tienen que
 * pasar o ninguna**. Una venta guardada cuya salida de inventario falló es
 * mercadería que desaparece del sistema y sigue en el estante; un movimiento de
 * caja sin su venta es dinero que aparece de la nada.
 *
 * Por eso este servicio abre la transacción y se la pasa a los cuatro
 * colaboradores, en vez de que cada uno abra la suya. Cada colaborador sabe de
 * lo suyo —`InventoryPostingService` de saldos, `CustomerCreditService` de
 * fiado— y ninguno sabe de ventas.
 *
 * **Los totales los calcula el servidor.** El cliente manda qué se vendió y
 * cómo se pagó; el precio, el impuesto y el descuento se resuelven aquí. Si el
 * total llegara hecho, esas reglas vivirían en dos sitios.
 */
@Injectable()
export class CheckoutService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly sequences: DocumentSequencesService,
    private readonly inventory: InventoryPostingService,
    private readonly credit: CustomerCreditService,
    private readonly sessions: CashSessionsService,
    private readonly posting: PostingService,
    private readonly invoiceIssuer: InvoiceIssuerService,
  ) {}

  // ─── Cobrar ───────────────────────────────────────────────────────────────

  async createSale(
    scope: TenantScope,
    userId: number,
    tenantId: number,
    input: CreateSaleInput,
  ): Promise<SaleReceipt> {
    const ctx = await this.loadContext(scope, input.branchUuid);

    // Sin caja abierta no se vende. Se comprueba antes de calcular nada: no
    // tiene sentido resolver veinte líneas para rechazar al final.
    const session = await this.sessions.requireOpenSession(
      scope,
      userId,
      input.branchUuid,
    );

    const lines = await this.priceLines(ctx, input);
    const totals = this.sumTotals(lines);

    const payments = await this.resolvePayments(ctx, input);
    const paid = money(payments.reduce((a, p) => a + p.amount, 0));
    const onCredit = money(input.creditAmount ?? 0);
    const due = money(totals.total - onCredit);

    if (onCredit < 0 || onCredit > totals.total) {
      throw new BadRequestException(
        `Lo fiado no puede pasar del total de la venta (${this.formatCordobas(totals.total)}).`,
      );
    }
    if (paid < due) {
      throw new BadRequestException(
        `Faltan ${this.formatCordobas(due - paid)} para completar la venta.`,
      );
    }

    // El vuelto solo sale del efectivo. Un pago con tarjeta por encima del
    // total no es un vuelto, es un cobro mal hecho.
    const cash = money(
      payments
        .filter((p) => p.type === PaymentMethodType.CASH)
        .reduce((a, p) => a + p.amount, 0),
    );
    const change = money(paid - due);
    if (change > cash) {
      throw new BadRequestException(
        'Solo se puede dar vuelto del efectivo. Ajustá el monto cobrado con tarjeta o transferencia.',
      );
    }

    if (onCredit > 0) {
      if (!ctx.allowCreditSales) {
        throw new BadRequestException(
          'Esta tienda no tiene el fiado habilitado. Se activa en configuración.',
        );
      }
      if (!input.customerUuid) {
        throw new BadRequestException(
          'Para fiar hay que elegir al cliente: sin nombre no hay a quién cobrarle después.',
        );
      }
    }

    // El RUC tecleado se valida antes de abrir la transacción: es un error del
    // cajero y no hay por qué tomar bloqueos para rechazarlo.
    const typedTaxId = this.normalizeTypedTaxId(input.customerTaxId);
    const typedName = input.customerName?.trim() || null;
    if (typedTaxId && !typedName && !input.customerUuid) {
      throw new BadRequestException(CUSTOMER_TAX_ID_REQUIRES_NAME);
    }

    return this.dataSource.transaction(async (manager) => {
      const customerId = input.customerUuid
        ? await this.customerId(manager, ctx.storeId, input.customerUuid)
        : undefined;

      // La serie se lee con `FOR SHARE` y antes de reservar el número: si la
      // factura no se puede emitir, no se consume ningún correlativo.
      const invoice =
        input.issueInvoice === true
          ? await this.invoiceIssuer.resolve(
              manager,
              ctx.storeId,
              ctx.branchId,
              { lock: true },
            )
          : null;
      if (invoice && !invoice.isAvailable) {
        throw new BadRequestException(invoice.unavailableReason);
      }

      const customer = await this.resolveCustomerSnapshot(
        manager,
        customerId,
        typedTaxId,
        typedName,
      );

      const saleNumber = invoice
        ? await this.sequences.next(
            manager,
            ctx.storeId,
            ctx.branchId,
            DocumentType.INVOICE,
            `${invoice.series}-`,
          )
        : await this.sequences.next(
            manager,
            ctx.storeId,
            ctx.branchId,
            DocumentType.RECEIPT,
            'V-',
          );

      const sale = await manager.save(
        manager.create(Sale, {
          uuid: uuidv4(),
          storeId: ctx.storeId,
          storeBranchId: ctx.branchId,
          customerId,
          createdBy: userId,
          userTenantId: tenantId,
          cashSessionId: session.id,
          saleNumber,
          source: SaleSource.POS,
          status: this.resolveStatus(due, onCredit),
          documentType: invoice ? DocumentType.INVOICE : DocumentType.RECEIPT,
          invoiceSeries: invoice?.series ?? null,
          dgiAuthorizationNumber: invoice?.dgiAuthorizationNumber ?? null,
          dgiAuthorizationDate: invoice?.dgiAuthorizationDate ?? null,
          customerName: customer.name ?? undefined,
          customerTaxId: customer.taxId ?? undefined,
          currencyCode: ctx.currencyCode,
          exchangeRate: 1,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          taxTotal: totals.taxTotal,
          total: totals.total,
          paidTotal: due,
          changeTotal: change,
          creditAmount: onCredit,
          notes: input.notes?.trim() || undefined,
          completedAt: new Date(),
        }),
      );

      // El fiado se carga **antes** de mover el inventario, y el orden importa
      // para el cajero: si la venta se pasa del crédito y además falta stock,
      // el error que sirve es el del crédito —lo puede autorizar el dueño— y no
      // el del estante. Al ir todo en la misma transacción, da igual para la
      // consistencia; da igual solo para la máquina.
      let customerBalance: number | null = null;
      if (onCredit > 0 && customerId) {
        const account = await this.credit.lockAccount(
          manager,
          ctx.storeId,
          customerId,
          ctx.defaultCreditLimit,
        );
        await this.credit.charge(manager, {
          account,
          storeBranchId: ctx.branchId,
          amount: onCredit,
          saleId: sale.id,
          dueDate: input.creditDueDate?.slice(0, 10),
          userId,
          overLimitApproved: input.overLimitApproved === true,
          customerName: await this.customerName(manager, customerId),
        });
        customerBalance = money(account.currentBalance + onCredit);
      }

      await this.writeLines(manager, ctx, sale.id, lines, userId);
      await this.writeDiscount(manager, sale.id, input, totals);
      await this.writePayments(
        manager,
        ctx,
        sale,
        payments,
        session.id,
        userId,
      );

      return this.toReceipt(sale, lines.length, session.uuid, customerBalance);
    });
  }

  // ─── Vista previa ─────────────────────────────────────────────────────────

  /**
   * Los totales que daría `createSale`, sin escribir nada.
   *
   * Usa el mismo `priceLines` + `sumTotals` que el cobro: así la pantalla del
   * POS muestra lo que el servidor va a cobrar. No exige caja abierta porque
   * eso no forma parte del cálculo.
   */
  async previewSale(
    scope: TenantScope,
    input: CreateSaleInput,
  ): Promise<SalePreview> {
    const ctx = await this.loadContext(scope, input.branchUuid);
    const lines = await this.priceLines(ctx, input);
    const totals = this.sumTotals(lines);

    return {
      ...totals,
      lines: lines.map((line) => ({
        variantUuid: line.variant.uuid,
        quantity: line.quantity,
        subtotal: line.subtotal,
        taxAmount: line.taxAmount,
        total: line.total,
      })),
    };
  }

  // ─── Pausar ───────────────────────────────────────────────────────────────

  /**
   * Guarda la venta sin cobrarla.
   *
   * Es una venta en estado `DRAFT`: **no toca inventario, ni caja, ni fiado**.
   * Nada de lo que hace una venta de verdad, porque todavía no lo es.
   *
   * Y no consume número de la serie. Le pone uno provisional con prefijo
   * `PAUSA-`: si gastara un correlativo, cada venta pausada que alguien
   * descarta dejaría un hueco en la numeración, y un hueco en una serie fiscal
   * hay que justificarlo. El número real se emite al cobrar.
   */
  async parkSale(
    scope: TenantScope,
    userId: number,
    tenantId: number,
    input: CreateSaleInput,
  ): Promise<SaleReceipt> {
    // `issueInvoice`, `customerTaxId` y `customerName` se ignoran a propósito:
    // una pausada sigue siendo DRAFT / PAUSA- / RECEIPT y los datos fiscales se
    // vuelven a preguntar al retomarla.
    const ctx = await this.loadContext(scope, input.branchUuid);
    const lines = await this.priceLines(ctx, input);
    const totals = this.sumTotals(lines);

    return this.dataSource.transaction(async (manager) => {
      const customerId = input.customerUuid
        ? await this.customerId(manager, ctx.storeId, input.customerUuid)
        : undefined;

      const sale = await manager.save(
        manager.create(Sale, {
          uuid: uuidv4(),
          storeId: ctx.storeId,
          storeBranchId: ctx.branchId,
          customerId,
          createdBy: userId,
          userTenantId: tenantId,
          saleNumber: `PAUSA-${uuidv4().slice(0, 8).toUpperCase()}`,
          source: SaleSource.POS,
          status: SaleStatus.DRAFT,
          documentType: DocumentType.RECEIPT,
          currencyCode: ctx.currencyCode,
          exchangeRate: 1,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          taxTotal: totals.taxTotal,
          total: totals.total,
          paidTotal: 0,
          changeTotal: 0,
          creditAmount: 0,
          notes: input.notes?.trim() || undefined,
        }),
      );

      // Las líneas sí se guardan: son lo que hay que devolver al carrito al
      // retomarla. Lo que no se guarda es ningún efecto sobre el mundo.
      await this.writeLines(manager, ctx, sale.id, lines, userId, {
        postInventory: false,
      });
      await this.writeDiscount(manager, sale.id, input, totals);

      return this.toReceipt(sale, lines.length, null, null);
    });
  }

  /**
   * Descarta una venta pausada.
   *
   * Se borra en lugar de anularse. Una pausada nunca movió nada, así que
   * dejarla como `CANCELLED` la metería en el conteo de ventas anuladas del
   * reporte, donde el dueño busca otra cosa: ventas que sí llegaron a existir.
   */
  async discardParkedSale(scope: TenantScope, uuid: string): Promise<string> {
    return this.dataSource.transaction(async (manager) => {
      const sale = await manager.findOne(Sale, {
        where: { uuid, storeId: this.singleStoreId(scope) },
      });
      if (!sale) throw new NotFoundException(`Venta ${uuid} no encontrada`);
      if (sale.status !== SaleStatus.DRAFT) {
        throw new BadRequestException(
          'Esa venta ya se cobró. Para deshacerla hay que anularla, no descartarla.',
        );
      }

      // El impuesto por línea cuelga de la línea, no de la venta, así que no
      // hay criterio de borrado directo: se resuelve con la subconsulta.
      await manager.query(
        `DELETE FROM sale_item_taxes
          WHERE sale_item_id IN (SELECT id FROM sale_items WHERE sale_id = $1)`,
        [sale.id],
      );
      await manager.delete(SaleItem, { saleId: sale.id });
      await manager.delete(SaleDiscount, { saleId: sale.id });
      await manager.delete(Sale, { id: sale.id });
      return sale.uuid;
    });
  }

  // ─── Anular ───────────────────────────────────────────────────────────────

  /**
   * Anula una venta del turno abierto.
   *
   * Solo del turno abierto, y a propósito: anular devuelve el efectivo a la
   * gaveta, y la gaveta de un turno ya cerrado está cuadrada y contada. Deshacer
   * una venta de ayer es una **devolución**, que es otro documento y otro flujo.
   */
  async cancelSale(
    scope: TenantScope,
    userId: number,
    input: CancelSaleInput,
  ): Promise<string> {
    if (input.reason.trim().length < 5) {
      throw new BadRequestException(
        'Escribí el motivo de la anulación: sin él, la caja queda con un hueco que nadie puede explicar.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      // Bloqueo de la fila antes de leer: cierra la doble anulación concurrente
      // y la carrera con el barrido contable. Va aparte del `findOne` porque
      // este lleva relaciones y Postgres rechaza `FOR UPDATE` sobre un outer join.
      await manager.query(
        `SELECT id FROM sales WHERE uuid = $1 AND store_id = $2 FOR UPDATE`,
        [input.uuid, this.singleStoreId(scope)],
      );

      const sale = await manager.findOne(Sale, {
        where: { uuid: input.uuid, storeId: this.singleStoreId(scope) },
        relations: { items: { productVariant: { product: true } } },
      });
      if (!sale)
        throw new NotFoundException(`Venta ${input.uuid} no encontrada`);
      if (sale.status === SaleStatus.CANCELLED) {
        throw new BadRequestException('Esa venta ya estaba anulada.');
      }
      if (sale.status === SaleStatus.DRAFT) {
        throw new BadRequestException(
          'Esa venta está pausada, no cobrada. Descartala en vez de anularla.',
        );
      }

      // Lo ya devuelto se revertiría dos veces (libro, inventario y caja).
      if (
        sale.status === SaleStatus.PARTIALLY_REFUNDED ||
        sale.status === SaleStatus.REFUNDED
      ) {
        throw new BadRequestException(
          'Esta venta ya tiene devoluciones. Registrá otra devolución en vez de anularla.',
        );
      }

      const session = sale.cashSessionId
        ? await manager.findOne(CashRegisterSession, {
            where: { id: sale.cashSessionId },
          })
        : null;

      if (session?.status !== CashSessionStatus.OPEN) {
        throw new BadRequestException(
          'Esa venta es de un turno ya cerrado. Para deshacerla hay que registrar una devolución.',
        );
      }

      if (
        sale.documentType === DocumentType.INVOICE &&
        !(await this.isSameDayInBranchZone(manager, sale.id))
      ) {
        throw new BadRequestException(INVOICE_CANCEL_SAME_DAY_ONLY);
      }

      // Si la venta ya estaba contabilizada, su asiento se revierte aquí mismo:
      // si falla (p. ej. período cerrado), la venta no queda anulada.
      await this.posting.reverseSaleEntry(manager, {
        storeId: sale.storeId,
        saleId: sale.id,
        saleNumber: sale.saleNumber,
        reason: input.reason.trim(),
        userId,
      });

      // Vuelve al estante.
      for (const item of sale.items ?? []) {
        await this.inventory.postSaleReturn(manager, {
          storeId: sale.storeId,
          storeBranchId: sale.storeBranchId,
          productVariantId: item.productVariantId,
          quantity: Number(item.quantity),
          // TypeORM entrega los `numeric` como texto: sin convertirlo, el costo
          // viaja como "32.00" y no como 32.
          unitCost:
            item.costPriceSnapshot === undefined ||
            item.costPriceSnapshot === null
              ? undefined
              : Number(item.costPriceSnapshot),
          userId,
          productName: item.productName,
          saleItemId: item.id,
        });
      }

      // Sale de la gaveta lo que había entrado en efectivo.
      const cash = await this.cashTakenBySale(manager, sale.id);
      if (cash > 0) {
        await manager.query(
          `INSERT INTO cash_movements
             (uuid, cash_session_id, movement_type, amount, description, created_by)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            uuidv4(),
            sale.cashSessionId,
            CashMovementType.REFUND,
            cash,
            `Anulación de la venta ${sale.saleNumber}: ${input.reason.trim()}`,
            userId,
          ],
        );
      }

      // Y se le quita al cliente lo que se le había fiado.
      if (Number(sale.creditAmount) > 0 && sale.customerId) {
        const account = await this.credit.lockAccount(
          manager,
          sale.storeId,
          sale.customerId,
          0,
        );
        await this.credit.reverse(manager, {
          account,
          storeBranchId: sale.storeBranchId,
          amount: Number(sale.creditAmount),
          saleId: sale.id,
          userId,
        });
      }

      await manager.update(Sale, sale.id, {
        status: SaleStatus.CANCELLED,
        cancellationReason: input.reason.trim(),
      });

      return sale.uuid;
    });
  }

  // ─── Cálculo ──────────────────────────────────────────────────────────────

  /**
   * Resuelve cada línea: precio, descuento e impuesto.
   *
   * El impuesto se calcula por variante y no por tienda porque una pulpería
   * vende arroz exento y gaseosa gravada en el mismo ticket. Y se resta hacia
   * atrás cuando es inclusivo: el precio del estante ya lo lleva dentro, así
   * que sumárselo cobraría de más al cliente que leyó el precio.
   * Ver docs/taxes.md.
   */
  private async priceLines(
    ctx: SaleContext,
    input: CreateSaleInput,
  ): Promise<PricedLine[]> {
    const variants = await this.loadVariants(
      ctx,
      input.items.map((i) => i.variantUuid),
    );

    // Base de cada línea: lo que se cobra antes del descuento de la venta.
    const bases = input.items.map((item) => {
      const variant = variants.get(item.variantUuid);
      if (!variant) {
        throw new NotFoundException(
          `El producto ${item.variantUuid} no está en el catálogo de esta tienda.`,
        );
      }
      const unitPrice = money(item.unitPrice ?? variant.basePrice);
      const lineDiscount = money(item.discountAmount ?? 0);
      const base = money(unitPrice * item.quantity - lineDiscount);
      if (base < 0) {
        throw new BadRequestException(
          `El descuento de ${variant.name} se pasa del precio de la línea.`,
        );
      }
      return { item, variant, unitPrice, lineDiscount, base };
    });

    const gross = money(bases.reduce((a, b) => a + b.base, 0));
    const discount = this.orderDiscount(input, gross);

    // El descuento del total se reparte entre las líneas en proporción a lo que
    // pesa cada una. Sin prorratearlo no se puede saber cuánto impuesto lleva
    // cada línea después de descontar, y el desglose del ticket saldría mal.
    let allocated = 0;
    return bases.map((b, index) => {
      const isLast = index === bases.length - 1;
      const share = isLast
        ? money(discount - allocated)
        : money(gross ? (discount * b.base) / gross : 0);
      allocated = money(allocated + share);

      const afterDiscount = money(b.base - share);
      const { subtotal, taxAmount, total, breakdown } = this.splitTaxes(
        ctx,
        b.variant,
        afterDiscount,
      );

      return {
        variant: b.variant,
        quantity: b.item.quantity,
        unitPrice: b.unitPrice,
        discountAmount: money(b.lineDiscount + share),
        subtotal,
        taxAmount,
        total,
        taxes: breakdown,
      };
    });
  }

  /**
   * Separa el impuesto de una línea.
   *
   * Con `is_inclusive` el precio ya lo trae dentro y se extrae hacia atrás; sin
   * él se suma al final. Es la diferencia entre que el cliente pague los C$100
   * que leyó en el estante o que le cobren C$115 y discuta, con razón.
   */
  private splitTaxes(
    ctx: SaleContext,
    variant: Variant,
    lineAmount: number,
  ): {
    subtotal: number;
    taxAmount: number;
    total: number;
    breakdown: PricedLine['taxes'];
  } {
    if (!ctx.taxEnabled || !variant.taxes.length) {
      return {
        subtotal: lineAmount,
        taxAmount: 0,
        total: lineAmount,
        breakdown: [],
      };
    }

    const inclusive = variant.taxes.filter((t) => t.inclusive);
    const exclusive = variant.taxes.filter((t) => !t.inclusive);

    const inclusiveRate = inclusive.reduce((a, t) => a + t.rate, 0);
    const base = money(lineAmount / (1 + inclusiveRate));
    const inclusiveTax = money(lineAmount - base);

    const exclusiveRate = exclusive.reduce((a, t) => a + t.rate, 0);
    const exclusiveTax = money(base * exclusiveRate);

    const breakdown = [
      ...inclusive.map((t) => ({
        taxId: t.id,
        name: t.name,
        rate: t.rate,
        classification: t.classification,
        amount: inclusiveRate
          ? money((inclusiveTax * t.rate) / inclusiveRate)
          : 0,
      })),
      ...exclusive.map((t) => ({
        taxId: t.id,
        name: t.name,
        rate: t.rate,
        classification: t.classification,
        amount: money(base * t.rate),
      })),
    ];

    return {
      subtotal: base,
      taxAmount: money(inclusiveTax + exclusiveTax),
      total: money(lineAmount + exclusiveTax),
      breakdown,
    };
  }

  /** El descuento que se aplica al total de la venta, no a una línea. */
  private orderDiscount(input: CreateSaleInput, gross: number): number {
    if (!input.discount) return 0;
    const { discountType, value } = input.discount;
    if (discountType === DiscountType.PERCENTAGE) {
      if (value > 100) {
        throw new BadRequestException('Un descuento no puede pasar del 100 %.');
      }
      return money((gross * value) / 100);
    }
    if (value > gross) {
      throw new BadRequestException(
        `El descuento no puede pasar del total, que es ${this.formatCordobas(gross)}.`,
      );
    }
    return money(value);
  }

  /**
   * Los totales salen de las líneas y de nada más.
   *
   * No recibe el input a propósito: el descuento de la venta ya se prorrateó
   * dentro de cada línea, así que volver a mirarlo aquí sería restarlo dos
   * veces.
   */
  private sumTotals(lines: PricedLine[]): {
    subtotal: number;
    taxTotal: number;
    discountTotal: number;
    total: number;
  } {
    return {
      subtotal: money(lines.reduce((a, l) => a + l.subtotal, 0)),
      taxTotal: money(lines.reduce((a, l) => a + l.taxAmount, 0)),
      discountTotal: money(lines.reduce((a, l) => a + l.discountAmount, 0)),
      total: money(lines.reduce((a, l) => a + l.total, 0)),
    };
  }

  private resolveStatus(due: number, onCredit: number): SaleStatus {
    if (onCredit <= 0) return SaleStatus.PAID;
    if (due <= 0) return SaleStatus.CREDIT;
    return SaleStatus.PARTIALLY_PAID;
  }

  // ─── Escritura ────────────────────────────────────────────────────────────

  private async writeLines(
    manager: EntityManager,
    ctx: SaleContext,
    saleId: number,
    lines: PricedLine[],
    userId: number,
    options: { postInventory?: boolean } = {},
  ): Promise<void> {
    for (const line of lines) {
      const item = await manager.save(
        manager.create(SaleItem, {
          uuid: uuidv4(),
          saleId,
          productVariantId: line.variant.id,
          productName: line.variant.name,
          sku: line.variant.sku,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          discountAmount: line.discountAmount,
          taxAmount: line.taxAmount,
          subtotal: line.subtotal,
          total: line.total,
          // El costo se congela en la línea. Si se leyera del catálogo al hacer
          // el reporte, subir el precio de compra reescribiría la utilidad de
          // todas las ventas pasadas.
          costPriceSnapshot: line.variant.costPrice,
        }),
      );

      for (const tax of line.taxes) {
        await manager.save(
          manager.create(SaleItemTax, {
            saleItemId: item.id,
            taxId: tax.taxId,
            taxName: tax.name,
            taxRate: tax.rate,
            taxClassification: tax.classification,
            taxAmount: tax.amount,
          }),
        );
      }

      if (options.postInventory !== false) {
        await this.inventory.postSaleOut(manager, {
          storeId: ctx.storeId,
          storeBranchId: ctx.branchId,
          productVariantId: line.variant.id,
          quantity: line.quantity,
          unitCost: line.variant.costPrice,
          userId,
          productName: line.variant.name,
          saleItemId: item.id,
          allowNegative: ctx.allowNegativeStock,
        });
      }
    }
  }

  private async writeDiscount(
    manager: EntityManager,
    saleId: number,
    input: CreateSaleInput,
    totals: { discountTotal: number },
  ): Promise<void> {
    if (!input.discount || totals.discountTotal <= 0) return;
    await manager.save(
      manager.create(SaleDiscount, {
        saleId,
        discountType: input.discount.discountType,
        description: input.discount.description,
        value: input.discount.value,
        amount: totals.discountTotal,
      }),
    );
  }

  private async writePayments(
    manager: EntityManager,
    ctx: SaleContext,
    sale: Sale,
    payments: ResolvedPayment[],
    cashSessionId: number,
    userId: number,
  ): Promise<void> {
    // El vuelto se descuenta una sola vez, del primer pago en efectivo. Si se
    // restara de cada uno, una venta pagada con dos billetes dejaría la gaveta
    // corta por el doble del cambio.
    let changeLeft = Number(sale.changeTotal);

    for (const payment of payments) {
      const saved = await manager.save(
        manager.create(SalePayment, {
          uuid: uuidv4(),
          saleId: sale.id,
          paymentMethodId: payment.id,
          amount: payment.amount,
          currencyCode: ctx.currencyCode,
          reference: payment.reference,
          status: PaymentStatus.COMPLETED,
          paidAt: new Date(),
        }),
      );

      // Solo el efectivo toca la gaveta. La tarjeta y la transferencia se
      // registran en la venta y se concilian con el banco aparte.
      if (payment.type !== PaymentMethodType.CASH) continue;

      const change = Math.min(changeLeft, payment.amount);
      changeLeft = money(changeLeft - change);
      const intoDrawer = money(payment.amount - change);
      if (intoDrawer <= 0) continue;

      await this.sessions.postSaleCash(manager, {
        cashSessionId,
        salePaymentId: saved.id,
        // Lo que queda en la caja es lo aplicado a la venta, no lo que el
        // cliente puso sobre el mostrador: el vuelto vuelve a salir.
        amount: intoDrawer,
        userId,
        reference: sale.saleNumber,
      });
    }
  }

  // ─── Lecturas de apoyo ────────────────────────────────────────────────────

  private async loadContext(
    scope: TenantScope,
    branchUuid: string,
  ): Promise<SaleContext> {
    const storeId = this.singleStoreId(scope);

    const [row] = await this.dataSource.query<
      Array<{
        currency_code: string;
        tax_enabled: boolean;
        allow_negative_stock: boolean;
        allow_credit_sales: boolean;
        default_credit_limit: string;
        branch_id: string | null;
      }>
    >(
      `
      SELECT s.currency_code,
             coalesce(st.tax_enabled, false)          AS tax_enabled,
             coalesce(st.allow_negative_stock, false) AS allow_negative_stock,
             coalesce(st.allow_credit_sales, false)   AS allow_credit_sales,
             coalesce(st.default_credit_limit, 0)     AS default_credit_limit,
             b.id                                      AS branch_id
        FROM stores s
        LEFT JOIN store_settings st ON st.store_id = s.id
        LEFT JOIN store_branches b  ON b.store_id = s.id
                                   AND b.uuid = $2
                                   AND b.deleted_at IS NULL
       WHERE s.id = $1
      `,
      [storeId, branchUuid],
    );

    if (!row) throw new NotFoundException('Tienda no encontrada');
    if (!row.branch_id) {
      throw new NotFoundException(`Sucursal ${branchUuid} no encontrada`);
    }

    return {
      storeId,
      branchId: Number(row.branch_id),
      currencyCode: row.currency_code,
      taxEnabled: row.tax_enabled,
      allowNegativeStock: row.allow_negative_stock,
      allowCreditSales: row.allow_credit_sales,
      defaultCreditLimit: Number(row.default_credit_limit),
    };
  }

  /**
   * Carga las variantes con sus impuestos en **dos consultas**, no en dos por
   * línea. Una venta de veinte productos no puede costar cuarenta viajes.
   */
  private async loadVariants(
    ctx: SaleContext,
    uuids: string[],
  ): Promise<Map<string, Variant>> {
    const unique = [...new Set(uuids)];

    const rows = await this.dataSource.query<
      Array<{
        id: string;
        uuid: string;
        sku: string;
        variant_name: string | null;
        product_name: string;
        base_price: string;
        cost_price: string;
      }>
    >(
      `
      SELECT pv.id, pv.uuid, pv.sku, pv.name AS variant_name,
             p.name AS product_name, pv.base_price, pv.cost_price
        FROM product_variants pv
        JOIN products p ON p.id = pv.product_id
       WHERE pv.store_id = $1
         AND pv.uuid = ANY($2::uuid[])
         AND pv.deleted_at IS NULL
      `,
      [ctx.storeId, unique],
    );

    const taxRows = ctx.taxEnabled
      ? await this.dataSource.query<
          Array<{
            product_variant_id: string;
            tax_id: string;
            name: string;
            rate: string;
            is_inclusive: boolean;
            classification: TaxClassification;
          }>
        >(
          `
          SELECT pvt.product_variant_id, t.id AS tax_id, t.name, t.rate, t.is_inclusive,
                 t.classification
            FROM product_variant_taxes pvt
            JOIN taxes t ON t.id = pvt.tax_id
           WHERE t.is_active = true
             AND pvt.product_variant_id = ANY($1::bigint[])
          `,
          [rows.map((r) => Number(r.id))],
        )
      : [];

    const byVariant = new Map<number, Variant['taxes']>();
    for (const tax of taxRows) {
      const key = Number(tax.product_variant_id);
      const list = byVariant.get(key) ?? [];
      list.push({
        id: Number(tax.tax_id),
        name: tax.name,
        rate: Number(tax.rate),
        inclusive: tax.is_inclusive,
        classification: tax.classification,
      });
      byVariant.set(key, list);
    }

    return new Map(
      rows.map((r) => [
        r.uuid,
        {
          id: Number(r.id),
          uuid: r.uuid,
          sku: r.sku,
          name: r.variant_name
            ? `${r.product_name} · ${r.variant_name}`
            : r.product_name,
          basePrice: Number(r.base_price),
          costPrice: Number(r.cost_price),
          taxes: byVariant.get(Number(r.id)) ?? [],
        },
      ]),
    );
  }

  private async resolvePayments(
    ctx: SaleContext,
    input: CreateSaleInput,
  ): Promise<ResolvedPayment[]> {
    if (!input.payments?.length) return [];

    const rows = await this.dataSource.query<
      Array<{
        id: string;
        uuid: string;
        name: string;
        type: PaymentMethodType;
        requires_reference: boolean;
      }>
    >(
      `SELECT id, uuid, name, type, requires_reference FROM payment_methods
        WHERE store_id = $1 AND is_active = true AND uuid = ANY($2::uuid[])`,
      [ctx.storeId, input.payments.map((p) => p.paymentMethodUuid)],
    );
    const byUuid = new Map(rows.map((r) => [r.uuid, r]));

    return input.payments.map((p) => {
      const method = byUuid.get(p.paymentMethodUuid);
      if (!method) {
        throw new NotFoundException(
          `La forma de pago ${p.paymentMethodUuid} no existe o está desactivada.`,
        );
      }

      // La forma de pago decide si hace falta el número de la operación.
      //
      // La columna estaba desde el diagrama original y no la leía nadie: se
      // podía cobrar una transferencia sin número y después no había con qué
      // buscarla en el estado del banco. Quien conciba una forma de pago sin
      // rastro la deja en `false` y no pasa nada.
      const reference = p.reference?.trim();
      if (method.requires_reference && !reference) {
        throw new BadRequestException(
          `${method.name} necesita el número de la operación para poder encontrarla después.`,
        );
      }

      return {
        id: Number(method.id),
        type: method.type,
        amount: money(p.amount),
        reference,
      };
    });
  }

  private async customerId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const [row] = await manager.query<Array<{ id: string }>>(
      `SELECT id FROM customers
        WHERE uuid = $1 AND store_id = $2 AND deleted_at IS NULL`,
      [uuid, storeId],
    );
    if (!row) throw new NotFoundException(`Cliente ${uuid} no encontrado`);
    return Number(row.id);
  }

  private async customerName(
    manager: EntityManager,
    customerId: number,
  ): Promise<string> {
    const [row] = await manager.query<Array<{ name: string }>>(
      `SELECT coalesce(NULLIF(business_name, ''),
                       NULLIF(btrim(concat_ws(' ', firstname, lastname)), ''),
                       'el cliente') AS name
         FROM customers WHERE id = $1`,
      [customerId],
    );
    return row?.name ?? 'el cliente';
  }

  /**
   * ¿La venta se completó hoy, en la zona horaria de su sucursal?
   *
   * Va en SQL porque la zona vive en `branch_settings` / `stores` y la
   * comparación de fechas locales es de la base, no de Node.
   */
  private async isSameDayInBranchZone(
    manager: EntityManager,
    saleId: number,
  ): Promise<boolean> {
    const [row] = await manager.query<Array<{ is_same_day: boolean }>>(
      `SELECT (coalesce(sa.completed_at, sa.created_at)
                  AT TIME ZONE coalesce(NULLIF(bs.timezone, ''), st.timezone))::date
                = (now() AT TIME ZONE coalesce(NULLIF(bs.timezone, ''), st.timezone))::date
                AS is_same_day
         FROM sales sa
         JOIN stores st ON st.id = sa.store_id
         LEFT JOIN branch_settings bs ON bs.store_branch_id = sa.store_branch_id
        WHERE sa.id = $1`,
      [saleId],
    );
    return row?.is_same_day === true;
  }

  /** RUC tecleado en el POS: vacío = ausente; si no cumple el formato, E5. */
  private normalizeTypedTaxId(raw: string | undefined): string | null {
    const normalized = normalizeRuc(raw?.trim() ?? '');
    if (normalized.length === 0) return null;
    if (!isValidRuc(normalized)) {
      throw new BadRequestException(RUC_FORMAT_MESSAGE);
    }
    return normalized;
  }

  /**
   * Copia del cliente para la venta: lo tecleado manda; si no, la ficha del
   * cliente registrado (su RUC solo si es válido: un valor legado no se imprime).
   */
  private async resolveCustomerSnapshot(
    manager: EntityManager,
    customerId: number | undefined,
    typedTaxId: string | null,
    typedName: string | null,
  ): Promise<CustomerSnapshot> {
    let registered: CustomerSnapshot = { taxId: null, name: null };
    if (customerId) {
      const [row] = await manager.query<
        Array<{ tax_id: string | null; name: string | null }>
      >(
        `SELECT tax_id,
                left(coalesce(NULLIF(business_name, ''),
                         NULLIF(btrim(concat_ws(' ', firstname, lastname)), '')), 255) AS name
           FROM customers WHERE id = $1`,
        [customerId],
      );
      const storedTaxId = row?.tax_id ? normalizeRuc(row.tax_id) : '';
      registered = {
        taxId: isValidRuc(storedTaxId) ? storedTaxId : null,
        name: row?.name ?? null,
      };
    }

    const taxId = typedTaxId ?? registered.taxId;
    const name = typedName ?? registered.name;
    if (taxId && !name) {
      throw new BadRequestException(CUSTOMER_TAX_ID_REQUIRES_NAME);
    }
    return { taxId, name };
  }

  /** Lo que esta venta metió en la gaveta, para poder sacarlo al anularla. */
  private async cashTakenBySale(
    manager: EntityManager,
    saleId: number,
  ): Promise<number> {
    const [row] = await manager.query<Array<{ total: string }>>(
      `SELECT coalesce(sum(m.amount), 0) AS total
         FROM cash_movements m
         JOIN sale_payments p ON p.id = m.sale_payment_id
        WHERE p.sale_id = $1 AND m.movement_type = 'SALE'`,
      [saleId],
    );
    return Number(row.total);
  }

  /**
   * El punto de venta trabaja siempre sobre una tienda concreta.
   *
   * `storeUuid` es obligatorio en la entrada y TenantGuard ya lo verificó; si
   * faltara, es que el resolver olvidó el guard.
   */
  private singleStoreId(scope: TenantScope): number {
    if (!scope.requestedStoreId) {
      throw new ForbiddenException(
        'El punto de venta necesita una tienda concreta',
      );
    }
    return scope.requestedStoreId;
  }

  private toReceipt(
    sale: Sale,
    itemCount: number,
    cashSessionUuid: string | null,
    customerBalance: number | null,
  ): SaleReceipt {
    return {
      uuid: sale.uuid,
      saleNumber: sale.saleNumber,
      status: sale.status,
      documentType: sale.documentType,
      customerName: sale.customerName ?? null,
      customerTaxId: sale.customerTaxId ?? null,
      subtotal: Number(sale.subtotal),
      discountTotal: Number(sale.discountTotal),
      taxTotal: Number(sale.taxTotal),
      total: Number(sale.total),
      paidTotal: Number(sale.paidTotal),
      creditAmount: Number(sale.creditAmount),
      changeTotal: Number(sale.changeTotal),
      itemCount,
      completedAt: sale.completedAt ?? null,
      cashSessionUuid,
      customerBalance,
    };
  }

  private formatCordobas(value: number): string {
    return `C$ ${value.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
