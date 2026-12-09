import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { AccountingPeriodStatus, VatCreditStatus } from '../../utils/enums';
import { AccountingSetupService } from './accounting-setup.service';

type Row = Record<string, string | null>;

/** Una línea de asiento, ya resuelta a id de cuenta. */
interface Line {
  accountId: number;
  debit: number;
  credit: number;
  description?: string;
  customerId?: number | null;
  supplierId?: number | null;
  employeeId?: number | null;
  reference?: string | null;
}

/** Lo que un barrido necesita saber. */
interface PostingContext {
  storeId: number;
  /** La zona de la tienda: sin ella, una venta de la tarde cambia de día. */
  timezone: string;
  from: string;
  to: string;
  userId: number;
}

/** Lo que el barrido encontró de un origen. */
export interface PostingResult {
  sourceType: string;
  label: string;
  posted: number;
  skipped: number;
  amount: number;
}

/** Céntimos: la comparación de dos `numeric(15,2)` se hace en enteros. */
const cents = (value: number): number => Math.round(value * 100);

const money = (value: string | null): number => Number(value ?? 0);

/**
 * El motor de asientos.
 *
 * Convierte lo que la tienda **ya registró** —ventas, devoluciones, compras,
 * gastos, abonos, movimientos de gaveta, arqueos y ajustes de inventario— en
 * asientos de partida doble. No inventa datos: cada asiento sale de un
 * documento que existe, y guarda de cuál (`source_type`, `source_id`).
 *
 * Tres invariantes que se cumplen sin excepción:
 *
 * 1. **Ningún asiento se escribe descuadrado.** Antes de insertar se comparan
 *    los cargos con los abonos en céntimos enteros, y si no coinciden la
 *    operación falla nombrando el documento. Un asiento descuadrado no rompe
 *    nada visible el día que se escribe: rompe el balance tres meses después,
 *    cuando ya nadie sabe de dónde salió.
 *
 * 2. **Cada documento se contabiliza una sola vez.** La garantía está en un
 *    índice único parcial sobre `(store_id, source_type, source_id)`, no en un
 *    `SELECT` previo: entre comprobar y escribir cabe otra petición, y el
 *    resultado sería el balance al doble.
 *
 * 3. **El motor no menciona ninguna cuenta por su código.** Pide
 *    `SALES_REVENUE` y la tabla de enlaces decide a cuál va. Así la tienda
 *    puede renumerar su plan sin que haya que desplegar código.
 *
 * **Sobre el descuento de venta.** El asiento abona "Ventas" por el neto, no
 * por el bruto con un contra-ingreso de descuentos. No es pereza: el POS
 * prorratea el descuento *dentro* de cada línea y recién entonces separa el
 * impuesto, así que con impuesto incluido en el precio el bruto no se puede
 * reconstruir —`subtotal + descuento` no da el bruto porque la base es
 * `(bruto − descuento) / (1 + tasa)`—. Un par "ingreso bruto / descuento" que
 * no cuadra con el total del documento es peor que un ingreso neto correcto.
 */
@Injectable()
export class PostingService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly setup: AccountingSetupService,
  ) {}

  // ─── El barrido ───────────────────────────────────────────────────────────

  /**
   * Contabiliza todo lo que falte en el rango.
   *
   * El rango existe porque el barrido es también la herramienta de reparación:
   * si algo se contabilizó mal y se anuló, se vuelve a barrer ese mes. Sin
   * rango habría que barrer la historia entera cada vez.
   *
   * Cada origen va en **su propia transacción**. Es deliberado: si el ajuste de
   * inventario de un día falla porque a un artículo le falta el costo, no tiene
   * por qué tirar abajo las cuatrocientas ventas que ya se contabilizaron bien.
   * El resultado dice qué entró y qué no.
   */
  async post(
    scope: TenantScope,
    storeUuid: string,
    from: string,
    to: string,
    userId: number,
  ): Promise<PostingResult[]> {
    const store = await this.setup.storeInfo(scope, storeUuid);
    const storeId = store.id;

    // El contexto viaja junto y no como cinco argumentos sueltos: la zona
    // horaria se añadió después, y con cinco parámetros posicionales por
    // barrido, olvidarla en uno solo habría movido de mes las ventas de la
    // tarde sin que nada avisara.
    const ctx: PostingContext = {
      storeId,
      timezone: store.timezone,
      from,
      to,
      userId,
    };

    if (!(await this.setup.isActive(storeId))) {
      throw new BadRequestException(
        'Esta tienda todavía no tiene contabilidad activada. Activala y volvé a intentar.',
      );
    }
    if (from > to) {
      throw new BadRequestException(
        'La fecha de inicio del rango es posterior a la de fin.',
      );
    }

    const sources: Array<{
      type: string;
      label: string;
      run: (
        manager: EntityManager,
      ) => Promise<{ posted: number; amount: number; skipped: number }>;
    }> = [
      {
        type: 'SALE',
        label: 'Ventas',
        run: (m) => this.postSales(m, ctx),
      },
      {
        type: 'SALE_RETURN',
        label: 'Devoluciones',
        run: (m) => this.postReturns(m, ctx),
      },
      {
        type: 'PURCHASE',
        label: 'Compras',
        run: (m) => this.postPurchases(m, ctx),
      },
      {
        type: 'PURCHASE_RETURN',
        label: 'Devoluciones a proveedores',
        run: (m) => this.postPurchaseReturns(m, ctx),
      },
      {
        type: 'PURCHASE_PAYMENT',
        label: 'Pagos a proveedores',
        run: (m) => this.postPurchasePayments(m, ctx),
      },
      {
        type: 'EXPENSE',
        label: 'Gastos',
        run: (m) => this.postExpenses(m, ctx),
      },
      {
        type: 'EXPENSE_PAYMENT',
        label: 'Pagos de gastos',
        run: (m) => this.postExpensePayments(m, ctx),
      },
      {
        type: 'IR_WITHHOLDING',
        label: 'Retenciones IR',
        run: (m) => this.postIrWithholdings(m, ctx, false),
      },
      {
        type: 'IR_WITHHOLDING_VOID',
        label: 'Retenciones IR anuladas',
        run: (m) => this.postIrWithholdings(m, ctx, true),
      },
      {
        type: 'CREDIT_PAYMENT',
        label: 'Abonos de clientes',
        run: (m) => this.postCreditPayments(m, ctx),
      },
      {
        type: 'CASH_MOVEMENT',
        label: 'Movimientos de gaveta',
        run: (m) => this.postCashMovements(m, ctx),
      },
      {
        type: 'CASH_SESSION',
        label: 'Diferencias de arqueo',
        run: (m) => this.postCashSessions(m, ctx),
      },
      {
        type: 'INVENTORY_ADJUSTMENT',
        label: 'Ajustes de inventario',
        run: (m) => this.postAdjustments(m, ctx),
      },
    ];

    const results: PostingResult[] = [];
    for (const source of sources) {
      try {
        const outcome = await this.dataSource.transaction((manager) =>
          source.run(manager),
        );
        results.push({
          sourceType: source.type,
          label: source.label,
          ...outcome,
        });
      } catch (error: unknown) {
        // El origen que falla se informa y el barrido sigue: el resto de los
        // orígenes no tiene culpa, y detenerse dejaría el libro más incompleto
        // que continuar.
        results.push({
          sourceType: source.type,
          label: `${source.label} — no se pudo: ${
            error instanceof Error ? error.message : 'error desconocido'
          }`,
          posted: 0,
          skipped: 0,
          amount: 0,
        });
      }
    }

    return results;
  }

  // ─── Ventas ───────────────────────────────────────────────────────────────

  /**
   * Una venta: la plata que entró, el impuesto que se debe y el costo de lo que
   * salió del estante.
   *
   * El costo va en el **mismo asiento** y no en uno aparte. Es inventario
   * permanente: la mercadería sale del activo en el momento en que sale de la
   * tienda, no al final del mes. Separarlo en dos asientos haría que un balance
   * a mitad de mes enseñara inventario que ya no está.
   */
  private async postSales(manager: EntityManager, ctx: PostingContext) {
    const { storeId, timezone, from, to, userId } = ctx;
    const accounts = await this.accountsFor(manager, storeId, [
      'CASH',
      'BANK',
      'ACCOUNTS_RECEIVABLE',
      'SALES_REVENUE',
      'VAT_PAYABLE',
      'COST_OF_GOODS',
      'INVENTORY',
    ]);

    const rows: Row[] = await manager.query(
      `
      SELECT s.id::text AS id, s.sale_number, s.customer_id::text AS customer_id,
             (coalesce(s.completed_at, s.created_at) AT TIME ZONE $4)::date::text AS entry_date,
             s.subtotal, s.tax_total, s.total, s.paid_total, s.change_total,
             s.credit_amount,
             coalesce(efectivo.monto, 0) AS cash_in,
             coalesce(banco.monto, 0)    AS bank_in,
             coalesce(costo.monto, 0)    AS cogs
        FROM sales s
        LEFT JOIN LATERAL (
          SELECT sum(p.amount) AS monto
            FROM sale_payments p
            JOIN payment_methods m ON m.id = p.payment_method_id
           WHERE p.sale_id = s.id AND p.status = 'COMPLETED' AND m.type = 'CASH'
        ) efectivo ON true
        LEFT JOIN LATERAL (
          SELECT sum(p.amount) AS monto
            FROM sale_payments p
            JOIN payment_methods m ON m.id = p.payment_method_id
           WHERE p.sale_id = s.id AND p.status = 'COMPLETED'
             AND m.type IN ('CARD', 'BANK_TRANSFER', 'MOBILE_PAYMENT', 'CHECK', 'OTHER')
        ) banco ON true
        LEFT JOIN LATERAL (
          SELECT sum(i.quantity * coalesce(i.cost_price_snapshot, 0)) AS monto
            FROM sale_items i WHERE i.sale_id = s.id
        ) costo ON true
       WHERE s.store_id = $1
         AND s.status NOT IN ('DRAFT', 'CANCELLED')
         AND (coalesce(s.completed_at, s.created_at) AT TIME ZONE $4)::date
               BETWEEN $2::date AND $3::date
         AND NOT EXISTS (
           SELECT 1 FROM journal_entries e
            WHERE e.store_id = s.store_id
              AND e.source_type = 'SALE' AND e.source_id = s.id::text
         )
       ORDER BY s.id
      `,
      [storeId, from, to, timezone],
    );

    let posted = 0;
    let skipped = 0;
    let amount = 0;

    for (const row of rows) {
      const subtotal = money(row.subtotal);
      const tax = money(row.tax_total);
      const credit = money(row.credit_amount);
      const cogs = money(row.cogs);
      // El vuelto sale del efectivo: la gaveta recibió lo entregado y devolvió
      // la diferencia, así que lo que se queda es el pago menos el vuelto.
      const cash = money(row.cash_in) - money(row.change_total);
      const bank = money(row.bank_in);
      const customerId = row.customer_id ? Number(row.customer_id) : null;

      const lines: Line[] = [];
      if (cash !== 0)
        lines.push({ accountId: accounts.CASH, debit: cash, credit: 0 });
      if (bank !== 0)
        lines.push({ accountId: accounts.BANK, debit: bank, credit: 0 });
      if (credit !== 0) {
        lines.push({
          accountId: accounts.ACCOUNTS_RECEIVABLE,
          debit: credit,
          credit: 0,
          customerId,
          description: 'Fiado de la venta',
        });
      }
      if (subtotal !== 0)
        lines.push({
          accountId: accounts.SALES_REVENUE,
          debit: 0,
          credit: subtotal,
        });
      if (tax !== 0)
        lines.push({ accountId: accounts.VAT_PAYABLE, debit: 0, credit: tax });
      if (cogs !== 0) {
        lines.push({
          accountId: accounts.COST_OF_GOODS,
          debit: cogs,
          credit: 0,
          description: 'Costo de lo vendido',
        });
        lines.push({
          accountId: accounts.INVENTORY,
          debit: 0,
          credit: cogs,
          description: 'Salida de mercadería',
        });
      }

      if (lines.length === 0) {
        skipped += 1;
        continue;
      }

      // Re-chequeo con bloqueo: si la venta se anuló entre el SELECT del barrido
      // y este punto, no se contabiliza (la anulación espera o ya commiteó).
      const [current]: Row[] = await manager.query(
        `SELECT status FROM sales WHERE id = $1 FOR UPDATE`,
        [row.id],
      );
      if (!current || current.status === 'CANCELLED') {
        skipped += 1;
        continue;
      }

      const written = await this.write(manager, {
        storeId,
        journalCode: 'VEN',
        date: row.entry_date as string,
        description: `Venta ${row.sale_number}`,
        sourceType: 'SALE',
        sourceId: row.id,
        reference: row.sale_number,
        lines,
        userId,
      });

      if (written !== null) {
        posted += 1;
        amount += money(row.total);
      } else {
        skipped += 1;
      }
    }

    return { posted, skipped, amount };
  }

  /**
   * Una devolución: el ingreso se resta, el impuesto se recupera y la
   * mercadería vuelve al estante.
   *
   * Va contra "Devoluciones sobre ventas" y no restando de "Ventas". El monto
   * devuelto es un dato que el dueño mira —dice qué se está vendiendo mal—, y
   * neteado dentro de Ventas desaparece.
   */
  private async postReturns(manager: EntityManager, ctx: PostingContext) {
    const { storeId, timezone, from, to, userId } = ctx;
    const accounts = await this.accountsFor(manager, storeId, [
      'CASH',
      'BANK',
      'ACCOUNTS_RECEIVABLE',
      'SALES_RETURNS',
      'VAT_PAYABLE',
      'COST_OF_GOODS',
      'INVENTORY',
    ]);

    const rows: Row[] = await manager.query(
      `
      SELECT r.id::text AS id, r.return_number, r.customer_id::text AS customer_id,
             (r.created_at AT TIME ZONE $4)::date::text AS entry_date,
             r.subtotal, r.tax_total, r.total,
             coalesce(efectivo.monto, 0) AS cash_out,
             coalesce(banco.monto, 0)    AS bank_out,
             coalesce(costo.monto, 0)    AS cogs
        FROM sale_returns r
        LEFT JOIN LATERAL (
          SELECT sum(p.amount) AS monto
            FROM sale_return_payments p
            JOIN payment_methods m ON m.id = p.payment_method_id
           WHERE p.return_id = r.id AND p.status = 'COMPLETED' AND m.type = 'CASH'
        ) efectivo ON true
        LEFT JOIN LATERAL (
          SELECT sum(p.amount) AS monto
            FROM sale_return_payments p
            JOIN payment_methods m ON m.id = p.payment_method_id
           WHERE p.return_id = r.id AND p.status = 'COMPLETED'
             AND m.type IN ('CARD', 'BANK_TRANSFER', 'MOBILE_PAYMENT', 'CHECK', 'OTHER')
        ) banco ON true
        LEFT JOIN LATERAL (
          SELECT sum(ri.quantity * coalesce(si.cost_price_snapshot, 0)) AS monto
            FROM sale_return_items ri
            LEFT JOIN sale_items si ON si.id = ri.sale_item_id
           WHERE ri.return_id = r.id
        ) costo ON true
       WHERE r.store_id = $1
         AND r.status = 'COMPLETED'
         AND (r.created_at AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
         AND NOT EXISTS (
           SELECT 1 FROM journal_entries e
            WHERE e.store_id = r.store_id
              AND e.source_type = 'SALE_RETURN' AND e.source_id = r.id::text
         )
       ORDER BY r.id
      `,
      [storeId, from, to, timezone],
    );

    let posted = 0;
    let skipped = 0;
    let amount = 0;

    for (const row of rows) {
      const subtotal = money(row.subtotal);
      const tax = money(row.tax_total);
      const total = money(row.total);
      const cogs = money(row.cogs);
      const cash = money(row.cash_out);
      const bank = money(row.bank_out);
      // Lo que no se devolvió en plata bajó la deuda del cliente.
      const toReceivable = total - cash - bank;
      const customerId = row.customer_id ? Number(row.customer_id) : null;

      const lines: Line[] = [];
      if (subtotal !== 0)
        lines.push({
          accountId: accounts.SALES_RETURNS,
          debit: subtotal,
          credit: 0,
        });
      if (tax !== 0)
        lines.push({
          accountId: accounts.VAT_PAYABLE,
          debit: tax,
          credit: 0,
          description: 'Impuesto que se recupera',
        });
      if (cash !== 0)
        lines.push({ accountId: accounts.CASH, debit: 0, credit: cash });
      if (bank !== 0)
        lines.push({ accountId: accounts.BANK, debit: 0, credit: bank });
      if (cents(toReceivable) !== 0) {
        lines.push({
          accountId: accounts.ACCOUNTS_RECEIVABLE,
          debit: 0,
          credit: toReceivable,
          customerId,
          description: 'Baja de la deuda del cliente',
        });
      }
      if (cogs !== 0) {
        lines.push({
          accountId: accounts.INVENTORY,
          debit: cogs,
          credit: 0,
          description: 'Mercadería que vuelve',
        });
        lines.push({
          accountId: accounts.COST_OF_GOODS,
          debit: 0,
          credit: cogs,
        });
      }

      if (lines.length === 0) {
        skipped += 1;
        continue;
      }

      const written = await this.write(manager, {
        storeId,
        journalCode: 'VEN',
        date: row.entry_date as string,
        description: `Devolución ${row.return_number}`,
        sourceType: 'SALE_RETURN',
        sourceId: row.id,
        reference: row.return_number,
        lines,
        userId,
      });

      if (written !== null) {
        posted += 1;
        amount += total;
      } else {
        skipped += 1;
      }
    }

    return { posted, skipped, amount };
  }

  // ─── Compras ──────────────────────────────────────────────────────────────

  /** Una factura de compra: entra mercadería y nace la deuda con el proveedor. */
  private async postPurchases(manager: EntityManager, ctx: PostingContext) {
    // Sin `timezone`: `purchase_date` ya es una fecha y no un instante.
    const { storeId, from, to, userId } = ctx;
    const accounts = await this.accountsFor(manager, storeId, [
      'INVENTORY',
      'VAT_RECEIVABLE',
      'COST_OF_GOODS',
      'ACCOUNTS_PAYABLE',
    ]);

    const rows: Row[] = await manager.query(
      `
      SELECT p.id::text AS id, p.purchase_number, p.supplier_id::text AS supplier_id,
             p.purchase_date::text AS entry_date, p.subtotal, p.tax_total, p.total,
             p.supplier_invoice_number, p.vat_credit_status::text AS vat_credit_status
        FROM purchases p
       WHERE p.store_id = $1
         AND p.status NOT IN ('DRAFT', 'CANCELLED')
         AND p.purchase_date BETWEEN $2::date AND $3::date
         AND NOT EXISTS (
           SELECT 1 FROM journal_entries e
            WHERE e.store_id = p.store_id
              AND e.source_type = 'PURCHASE' AND e.source_id = p.id::text
         )
       ORDER BY p.id
      `,
      // Sin la zona: `purchase_date` ya es una fecha, no un instante, y
      // Postgres rechaza un parámetro que se enlaza y no se usa.
      [storeId, from, to],
    );

    let posted = 0;
    let skipped = 0;
    let amount = 0;

    for (const row of rows) {
      const subtotal = money(row.subtotal);
      const tax = money(row.tax_total);
      const total = money(row.total);
      const supplierId = row.supplier_id ? Number(row.supplier_id) : null;

      const lines: Line[] = [];
      if (subtotal !== 0)
        lines.push({
          accountId: accounts.INVENTORY,
          debit: subtotal,
          credit: 0,
        });
      // El IVA es crédito fiscal solo si el documento quedó marcado
      // `CREDITABLE` al registrarse; si no, es un costo más. Va a "Costo de
      // ventas" y no a "Inventario": el costo del kardex sale de la recepción
      // (sin IVA), y capitalizarlo acá dejaría un residuo eterno entre el
      // mayor y el kardex.
      if (tax !== 0) {
        const isCreditable =
          row.vat_credit_status === VatCreditStatus.CREDITABLE;
        lines.push({
          accountId: isCreditable
            ? accounts.VAT_RECEIVABLE
            : accounts.COST_OF_GOODS,
          debit: tax,
          credit: 0,
          ...(!isCreditable && { description: 'IVA no acreditable' }),
        });
      }
      if (total !== 0) {
        lines.push({
          accountId: accounts.ACCOUNTS_PAYABLE,
          debit: 0,
          credit: total,
          supplierId,
          reference: row.supplier_invoice_number,
        });
      }

      if (lines.length === 0) {
        skipped += 1;
        continue;
      }

      const written = await this.write(manager, {
        storeId,
        journalCode: 'COM',
        date: row.entry_date as string,
        description: `Compra ${row.purchase_number}`,
        sourceType: 'PURCHASE',
        sourceId: row.id,
        reference: row.supplier_invoice_number ?? row.purchase_number,
        lines,
        userId,
      });

      if (written !== null) {
        posted += 1;
        amount += total;
      } else {
        skipped += 1;
      }
    }

    return { posted, skipped, amount };
  }

  /**
   * Una devolución a proveedor: baja la deuda por el total con IVA, sale la
   * mercadería del inventario y el IVA vuelve por donde entró (crédito fiscal
   * o costo, según el estado de la compra).
   *
   * Solo se procesan las devoluciones con `vat_credit_status` no nulo, que son
   * las registradas con IVA: barrer meses viejos no inventa asientos en
   * períodos ya cerrados.
   */
  private async postPurchaseReturns(
    manager: EntityManager,
    ctx: PostingContext,
  ) {
    const { storeId, timezone, from, to, userId } = ctx;
    const accounts = await this.accountsFor(manager, storeId, [
      'INVENTORY',
      'VAT_RECEIVABLE',
      'COST_OF_GOODS',
      'ACCOUNTS_PAYABLE',
    ]);

    const rows: Row[] = await manager.query(
      `
      SELECT r.id::text AS id, r.return_number, r.supplier_id::text AS supplier_id,
             (coalesce(r.completed_at, r.created_at) AT TIME ZONE $4)::date::text
               AS entry_date,
             r.subtotal, r.tax_total, r.total,
             r.vat_credit_status::text AS vat_credit_status
        FROM purchase_returns r
       WHERE r.store_id = $1
         AND r.status = 'COMPLETED'
         AND r.vat_credit_status IS NOT NULL
         AND (coalesce(r.completed_at, r.created_at) AT TIME ZONE $4)::date
             BETWEEN $2::date AND $3::date
         AND NOT EXISTS (
           SELECT 1 FROM journal_entries e
            WHERE e.store_id = r.store_id
              AND e.source_type = 'PURCHASE_RETURN' AND e.source_id = r.id::text
         )
       ORDER BY r.id
      `,
      [storeId, from, to, timezone],
    );

    let posted = 0;
    let skipped = 0;
    let amount = 0;

    for (const row of rows) {
      const subtotal = money(row.subtotal);
      const tax = money(row.tax_total);
      const total = money(row.total);
      const supplierId = row.supplier_id ? Number(row.supplier_id) : null;

      const lines: Line[] = [];
      if (total !== 0) {
        lines.push({
          accountId: accounts.ACCOUNTS_PAYABLE,
          debit: total,
          credit: 0,
          supplierId,
          description: 'Baja de la deuda con el proveedor',
        });
      }
      if (subtotal !== 0) {
        lines.push({
          accountId: accounts.INVENTORY,
          debit: 0,
          credit: subtotal,
          description: 'Mercadería que se devuelve',
        });
      }
      if (tax !== 0) {
        const isCreditable =
          row.vat_credit_status === VatCreditStatus.CREDITABLE;
        lines.push({
          accountId: isCreditable
            ? accounts.VAT_RECEIVABLE
            : accounts.COST_OF_GOODS,
          debit: 0,
          credit: tax,
          ...(!isCreditable && { description: 'IVA no acreditable' }),
        });
      }

      if (lines.length === 0) {
        skipped += 1;
        continue;
      }

      const written = await this.write(manager, {
        storeId,
        journalCode: 'COM',
        date: row.entry_date as string,
        description: `Devolución a proveedor ${row.return_number}`,
        sourceType: 'PURCHASE_RETURN',
        sourceId: row.id,
        reference: row.return_number,
        lines,
        userId,
      });

      if (written !== null) {
        posted += 1;
        amount += total;
      } else {
        skipped += 1;
      }
    }

    return { posted, skipped, amount };
  }

  /** Un pago a proveedor: baja la deuda y sale la plata. */
  private async postPurchasePayments(
    manager: EntityManager,
    ctx: PostingContext,
  ) {
    const { storeId, timezone, from, to, userId } = ctx;
    const accounts = await this.accountsFor(manager, storeId, [
      'CASH',
      'BANK',
      'ACCOUNTS_PAYABLE',
    ]);

    const rows: Row[] = await manager.query(
      `
      SELECT pp.id::text AS id, pp.amount, pp.reference,
             (coalesce(pp.paid_at, pp.created_at) AT TIME ZONE $4)::date::text AS entry_date,
             p.purchase_number, p.supplier_id::text AS supplier_id,
             coalesce(m.type::text, 'CASH') AS method
        FROM purchase_payments pp
        JOIN purchases p           ON p.id = pp.purchase_id
        LEFT JOIN payment_methods m ON m.id = pp.payment_method_id
       WHERE p.store_id = $1
         AND pp.status = 'COMPLETED'
         AND (coalesce(pp.paid_at, pp.created_at) AT TIME ZONE $4)::date
               BETWEEN $2::date AND $3::date
         AND NOT EXISTS (
           SELECT 1 FROM journal_entries e
            WHERE e.store_id = p.store_id
              AND e.source_type = 'PURCHASE_PAYMENT' AND e.source_id = pp.id::text
         )
       ORDER BY pp.id
      `,
      [storeId, from, to, timezone],
    );

    let posted = 0;
    let skipped = 0;
    let amount = 0;

    for (const row of rows) {
      const value = money(row.amount);
      if (value === 0) {
        skipped += 1;
        continue;
      }
      const supplierId = row.supplier_id ? Number(row.supplier_id) : null;

      const written = await this.write(manager, {
        storeId,
        journalCode: 'COM',
        date: row.entry_date as string,
        description: `Pago de la compra ${row.purchase_number}`,
        sourceType: 'PURCHASE_PAYMENT',
        sourceId: row.id,
        reference: row.reference ?? row.purchase_number,
        lines: [
          {
            accountId: accounts.ACCOUNTS_PAYABLE,
            debit: value,
            credit: 0,
            supplierId,
          },
          {
            accountId: row.method === 'CASH' ? accounts.CASH : accounts.BANK,
            debit: 0,
            credit: value,
          },
        ],
        userId,
      });

      if (written !== null) {
        posted += 1;
        amount += value;
      } else {
        skipped += 1;
      }
    }

    return { posted, skipped, amount };
  }

  // ─── Gastos ───────────────────────────────────────────────────────────────

  /**
   * Un gasto: nace la obligación de pagarlo.
   *
   * Se contabiliza al **aprobarse**, no al pagarse. Es lo que hace que el
   * estado de resultados de agosto lleve el alquiler de agosto aunque se pague
   * en septiembre; contabilizarlo al pagar movería el gasto de mes y el
   * resultado de los dos meses saldría mal.
   *
   * Un borrador no se contabiliza: es un papel que alguien apuntó y nadie
   * revisó todavía.
   */
  private async postExpenses(manager: EntityManager, ctx: PostingContext) {
    // Sin `timezone`: `expense_date` ya es una fecha y no un instante.
    const { storeId, from, to, userId } = ctx;
    const accounts = await this.accountsFor(manager, storeId, [
      'OPERATING_EXPENSES',
      'VAT_RECEIVABLE',
      'EXPENSES_PAYABLE',
    ]);

    const rows: Row[] = await manager.query(
      `
      SELECT x.id::text AS id, x.expense_number, x.supplier_id::text AS supplier_id,
             x.employee_id::text AS employee_id, x.expense_date::text AS entry_date,
             x.subtotal, x.tax_total, x.total, x.vendor_reference, x.description,
             x.vat_credit_status::text AS vat_credit_status
        FROM expenses x
       WHERE x.store_id = $1
         AND x.deleted_at IS NULL
         AND x.status NOT IN ('DRAFT', 'CANCELLED')
         AND x.expense_date BETWEEN $2::date AND $3::date
         AND NOT EXISTS (
           SELECT 1 FROM journal_entries e
            WHERE e.store_id = x.store_id
              AND e.source_type = 'EXPENSE' AND e.source_id = x.id::text
         )
       ORDER BY x.id
      `,
      // `expense_date` también es fecha: la zona no aplica.
      [storeId, from, to],
    );

    let posted = 0;
    let skipped = 0;
    let amount = 0;

    for (const row of rows) {
      const tax = money(row.tax_total);
      const total = money(row.total);
      const supplierId = row.supplier_id ? Number(row.supplier_id) : null;
      const employeeId = row.employee_id ? Number(row.employee_id) : null;
      // IVA no acreditable: se suma a la cuenta de cada línea y no hay línea de
      // "IVA acreditable". El crédito sigue en una sola línea por gasto.
      const isCreditable = row.vat_credit_status === VatCreditStatus.CREDITABLE;

      // El gasto se reparte por línea: cada categoría puede tener su propia
      // cuenta. Sin este reparto, el estado de resultados diría que la tienda
      // gasta todo en "gastos de operación", que es justo lo que la pantalla de
      // gastos evita al pedir categoría por línea.
      const details: Row[] = await manager.query(
        `
        -- La cuenta sale de tres sitios, en orden: la que la línea del gasto
        -- traiga escrita, la de su categoría, y si ninguna la tiene, la del
        -- enlace por omisión. Las dos primeras columnas ya existían en el
        -- esquema y estaban sin usar; es exactamente para esto que están.
        SELECT coalesce(i.accounting_account_id, c.accounting_account_id, $2)::text
                 AS account_id,
               sum(i.subtotal + CASE WHEN $3::boolean THEN 0 ELSE i.tax_amount END)
                 AS monto,
               coalesce(c.name, 'Sin categoría') AS label
          FROM expense_items i
          LEFT JOIN expense_categories c ON c.id = i.expense_category_id
         WHERE i.expense_id = $1
         GROUP BY coalesce(i.accounting_account_id, c.accounting_account_id, $2),
                  coalesce(c.name, 'Sin categoría')
        `,
        [Number(row.id), accounts.OPERATING_EXPENSES, isCreditable],
      );

      const lines: Line[] = [];
      for (const detail of details) {
        const value = money(detail.monto);
        if (value === 0) continue;
        lines.push({
          accountId: Number(detail.account_id),
          debit: value,
          credit: 0,
          description: detail.label as string,
          supplierId,
          employeeId,
        });
      }
      if (tax !== 0 && isCreditable)
        lines.push({
          accountId: accounts.VAT_RECEIVABLE,
          debit: tax,
          credit: 0,
        });
      if (total !== 0) {
        lines.push({
          accountId: accounts.EXPENSES_PAYABLE,
          debit: 0,
          credit: total,
          supplierId,
          employeeId,
          reference: row.vendor_reference,
        });
      }

      if (lines.length === 0) {
        skipped += 1;
        continue;
      }

      const written = await this.write(manager, {
        storeId,
        journalCode: 'GAS',
        date: row.entry_date as string,
        description: `Gasto ${row.expense_number}${row.description ? ` — ${row.description}` : ''}`,
        sourceType: 'EXPENSE',
        sourceId: row.id,
        reference: row.vendor_reference ?? row.expense_number,
        lines,
        userId,
      });

      if (written !== null) {
        posted += 1;
        amount += total;
      } else {
        skipped += 1;
      }
    }

    return { posted, skipped, amount };
  }

  /** El pago de un gasto: baja la obligación y sale la plata. */
  private async postExpensePayments(
    manager: EntityManager,
    ctx: PostingContext,
  ) {
    const { storeId, timezone, from, to, userId } = ctx;
    const accounts = await this.accountsFor(manager, storeId, [
      'CASH',
      'BANK',
      'EXPENSES_PAYABLE',
    ]);

    const rows: Row[] = await manager.query(
      `
      SELECT ep.id::text AS id, ep.amount, ep.reference,
             (coalesce(ep.paid_at, ep.created_at) AT TIME ZONE $4)::date::text AS entry_date,
             x.expense_number, x.supplier_id::text AS supplier_id,
             coalesce(m.type::text, 'CASH') AS method
        FROM expense_payments ep
        JOIN expenses x            ON x.id = ep.expense_id
        LEFT JOIN payment_methods m ON m.id = ep.payment_method_id
       WHERE x.store_id = $1
         AND ep.status = 'COMPLETED'
         AND (coalesce(ep.paid_at, ep.created_at) AT TIME ZONE $4)::date
               BETWEEN $2::date AND $3::date
         AND NOT EXISTS (
           SELECT 1 FROM journal_entries e
            WHERE e.store_id = x.store_id
              AND e.source_type = 'EXPENSE_PAYMENT' AND e.source_id = ep.id::text
         )
       ORDER BY ep.id
      `,
      [storeId, from, to, timezone],
    );

    let posted = 0;
    let skipped = 0;
    let amount = 0;

    for (const row of rows) {
      const value = money(row.amount);
      if (value === 0) {
        skipped += 1;
        continue;
      }

      const written = await this.write(manager, {
        storeId,
        journalCode: 'GAS',
        date: row.entry_date as string,
        description: `Pago del gasto ${row.expense_number}`,
        sourceType: 'EXPENSE_PAYMENT',
        sourceId: row.id,
        reference: row.reference ?? row.expense_number,
        lines: [
          {
            accountId: accounts.EXPENSES_PAYABLE,
            debit: value,
            credit: 0,
            supplierId: row.supplier_id ? Number(row.supplier_id) : null,
          },
          {
            accountId: row.method === 'CASH' ? accounts.CASH : accounts.BANK,
            debit: 0,
            credit: value,
          },
        ],
        userId,
      });

      if (written !== null) {
        posted += 1;
        amount += value;
      } else {
        skipped += 1;
      }
    }

    return { posted, skipped, amount };
  }

  // ─── Retenciones IR ───────────────────────────────────────────────────────

  /**
   * La retención IR hecha a un proveedor, o su anulación.
   *
   * Dr 2101 (compra) o 2102 (gasto) / Cr 2104: la deuda con el proveedor baja
   * por lo retenido y nace la obligación con la DGI. El asiento de la compra o
   * del gasto y el de sus pagos no cambian: la compra sigue acreditando 2101 por
   * el total y los pagos lo debitan por el neto, así que el saldo del proveedor
   * cierra en 0.
   *
   * **Se barren todas, sin importar el estado actual.** Una retención anulada
   * conserva su asiento `IR_WITHHOLDING` en el mes en que se hizo y suma el suyo
   * `IR_WITHHOLDING_VOID`, fechado el día de la anulación: son líneas
   * independientes y no una reversa enlazada, así que el orden en que se barran
   * no importa. El mes ya declarado no se reabre.
   */
  private async postIrWithholdings(
    manager: EntityManager,
    ctx: PostingContext,
    isVoid: boolean,
  ) {
    // Sin `timezone`: `withheld_on` y `voided_on` ya son fechas.
    const { storeId, from, to, userId } = ctx;
    const accounts = await this.accountsFor(manager, storeId, [
      'ACCOUNTS_PAYABLE',
      'EXPENSES_PAYABLE',
      'IR_WITHHOLDING_PAYABLE',
    ]);
    const sourceType = isVoid ? 'IR_WITHHOLDING_VOID' : 'IR_WITHHOLDING';
    const dateColumn = isVoid ? 'w.voided_on' : 'w.withheld_on';

    const rows: Row[] = await manager.query(
      `
      SELECT w.id::text AS id, w.withholding_number, w.amount, w.code,
             w.party_name, w.supplier_id::text AS supplier_id,
             w.source_type::text AS source_type,
             ${dateColumn}::text AS entry_date
        FROM ir_withholdings w
       WHERE w.store_id = $1
         ${isVoid ? "AND w.status = 'VOIDED'" : ''}
         AND ${dateColumn} BETWEEN $2::date AND $3::date
         AND NOT EXISTS (
           SELECT 1 FROM journal_entries e
            WHERE e.store_id = w.store_id
              AND e.source_type = '${sourceType}' AND e.source_id = w.id::text
         )
       ORDER BY w.id
      `,
      [storeId, from, to],
    );

    let posted = 0;
    let skipped = 0;
    let amount = 0;

    for (const row of rows) {
      const value = money(row.amount);
      const isPurchase = row.source_type === 'PURCHASE';
      const payable = isPurchase
        ? accounts.ACCOUNTS_PAYABLE
        : accounts.EXPENSES_PAYABLE;
      const supplierId = row.supplier_id ? Number(row.supplier_id) : null;

      const payableLine: Line = {
        accountId: payable,
        debit: isVoid ? 0 : value,
        credit: isVoid ? value : 0,
        supplierId,
      };
      const withholdingLine: Line = {
        accountId: accounts.IR_WITHHOLDING_PAYABLE,
        debit: isVoid ? value : 0,
        credit: isVoid ? 0 : value,
        description: `Código ${row.code}`,
      };

      const written = await this.write(manager, {
        storeId,
        journalCode: isPurchase ? 'COM' : 'GAS',
        date: row.entry_date as string,
        description: `${isVoid ? 'Anulación de la retención' : 'Retención'} ${row.withholding_number} a ${row.party_name}`,
        sourceType,
        sourceId: row.id,
        reference: row.withholding_number,
        lines: [payableLine, withholdingLine],
        userId,
      });

      if (written !== null) {
        posted += 1;
        amount += value;
      } else {
        skipped += 1;
      }
    }

    return { posted, skipped, amount };
  }

  // ─── Caja ─────────────────────────────────────────────────────────────────

  /** Un abono de un cliente: entra la plata y baja lo que debe. */
  private async postCreditPayments(
    manager: EntityManager,
    ctx: PostingContext,
  ) {
    const { storeId, timezone, from, to, userId } = ctx;
    const accounts = await this.accountsFor(manager, storeId, [
      'CASH',
      'BANK',
      'ACCOUNTS_RECEIVABLE',
    ]);

    const rows: Row[] = await manager.query(
      `
      SELECT t.id::text AS id, t.amount, t.reference,
             (t.created_at AT TIME ZONE $4)::date::text AS entry_date,
             a.customer_id::text AS customer_id,
             btrim(coalesce(c.firstname, '') || ' ' || coalesce(c.lastname, '')) AS customer_name,
             c.business_name,
             (cm.id IS NOT NULL) AS in_drawer
        FROM customer_credit_transactions t
        JOIN customer_credit_accounts a ON a.id = t.credit_account_id
        JOIN customers c                ON c.id = a.customer_id
        LEFT JOIN cash_movements cm      ON cm.credit_transaction_id = t.id
       WHERE c.store_id = $1
         AND t.transaction_type = 'PAYMENT'
         AND (t.created_at AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
         AND NOT EXISTS (
           SELECT 1 FROM journal_entries e
            WHERE e.store_id = $1
              AND e.source_type = 'CREDIT_PAYMENT' AND e.source_id = t.id::text
         )
       ORDER BY t.id
      `,
      [storeId, from, to, timezone],
    );

    let posted = 0;
    let skipped = 0;
    let amount = 0;

    for (const row of rows) {
      const value = money(row.amount);
      if (value === 0) {
        skipped += 1;
        continue;
      }
      const who =
        (row.business_name && row.business_name.trim()) ||
        (row.customer_name && row.customer_name.trim()) ||
        'cliente';

      const written = await this.write(manager, {
        storeId,
        journalCode: 'CAJ',
        date: row.entry_date as string,
        description: `Abono de ${who}`,
        sourceType: 'CREDIT_PAYMENT',
        sourceId: row.id,
        reference: row.reference,
        lines: [
          {
            // Si el abono dejó rastro en la gaveta fue en efectivo; si no,
            // entró por banco. Es la única señal que hay, y es fiable: el
            // abono en efectivo escribe su movimiento de caja siempre.
            // `pg` devuelve el booleano como `true`/`false` reales, pero el
            // tipo `Row` lo declara como texto: se normaliza con `Boolean`.
            accountId: row.in_drawer ? accounts.CASH : accounts.BANK,
            debit: value,
            credit: 0,
          },
          {
            accountId: accounts.ACCOUNTS_RECEIVABLE,
            debit: 0,
            credit: value,
            customerId: row.customer_id ? Number(row.customer_id) : null,
          },
        ],
        userId,
      });

      if (written !== null) {
        posted += 1;
        amount += value;
      } else {
        skipped += 1;
      }
    }

    return { posted, skipped, amount };
  }

  /**
   * Las entradas y salidas de gaveta que no vienen de otra cosa.
   *
   * Solo las que **no** tienen origen conocido: una venta, un abono, una
   * devolución o el pago de un gasto ya escribieron su propio asiento, y
   * contabilizar además su movimiento de caja duplicaría la plata. De ahí las
   * cuatro columnas de enlace en el `WHERE`.
   *
   * Van contra "Partidas por clasificar" a propósito. El sistema no sabe si un
   * retiro fue el dueño llevándose plata, un depósito al banco o un pago que
   * nadie registró; inventar una cuenta sería falsear el libro. La cuenta de
   * paso deja el balance cuadrado y la pantalla enseña cuánto hay pendiente de
   * reclasificar, que es lo que obliga a hacerlo.
   */
  private async postCashMovements(manager: EntityManager, ctx: PostingContext) {
    const { storeId, timezone, from, to, userId } = ctx;
    const accounts = await this.accountsFor(manager, storeId, [
      'CASH',
      'UNCLASSIFIED',
    ]);

    const rows: Row[] = await manager.query(
      `
      SELECT cm.id::text AS id, cm.movement_type::text AS movement_type,
             cm.amount, cm.reference, cm.description,
             (cm.created_at AT TIME ZONE $4)::date::text AS entry_date
        FROM cash_movements cm
        JOIN cash_register_sessions se ON se.id = cm.cash_session_id
        JOIN cash_registers cr         ON cr.id = se.cash_register_id
        JOIN store_branches b          ON b.id = cr.store_branch_id
       WHERE b.store_id = $1
         AND cm.movement_type IN ('DEPOSIT', 'WITHDRAWAL', 'ADJUSTMENT')
         AND cm.sale_payment_id IS NULL
         AND cm.sale_return_payment_id IS NULL
         AND cm.credit_transaction_id IS NULL
         AND cm.expense_payment_id IS NULL
         AND (cm.created_at AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
         AND NOT EXISTS (
           SELECT 1 FROM journal_entries e
            WHERE e.store_id = $1
              AND e.source_type = 'CASH_MOVEMENT' AND e.source_id = cm.id::text
         )
       ORDER BY cm.id
      `,
      [storeId, from, to, timezone],
    );

    let posted = 0;
    let skipped = 0;
    let amount = 0;

    for (const row of rows) {
      const value = money(row.amount);
      if (value === 0) {
        skipped += 1;
        continue;
      }
      // Un depósito entra a la gaveta; un retiro sale. El ajuste se firma por
      // el signo del monto, que es como lo escribe el arqueo.
      const intoDrawer =
        row.movement_type === 'DEPOSIT' ||
        (row.movement_type === 'ADJUSTMENT' && value > 0);
      const absolute = Math.abs(value);

      const written = await this.write(manager, {
        storeId,
        journalCode: 'CAJ',
        date: row.entry_date as string,
        description:
          row.description ??
          (intoDrawer
            ? 'Entrada de gaveta sin motivo'
            : 'Salida de gaveta sin motivo'),
        sourceType: 'CASH_MOVEMENT',
        sourceId: row.id,
        reference: row.reference,
        lines: intoDrawer
          ? [
              { accountId: accounts.CASH, debit: absolute, credit: 0 },
              { accountId: accounts.UNCLASSIFIED, debit: 0, credit: absolute },
            ]
          : [
              { accountId: accounts.UNCLASSIFIED, debit: absolute, credit: 0 },
              { accountId: accounts.CASH, debit: 0, credit: absolute },
            ],
        userId,
      });

      if (written !== null) {
        posted += 1;
        amount += absolute;
      } else {
        skipped += 1;
      }
    }

    return { posted, skipped, amount };
  }

  /**
   * La diferencia del arqueo.
   *
   * Es el único asiento que sale de un turno y no de un documento, y hace falta
   * porque si no la caja del libro nunca cuadra con la gaveta real: el faltante
   * existió, alguien se lo llevó o se dio un vuelto mal, y el libro tiene que
   * decirlo. Sin este asiento, "Caja" en el balance es lo que *debería* haber,
   * no lo que hay.
   */
  private async postCashSessions(manager: EntityManager, ctx: PostingContext) {
    const { storeId, timezone, from, to, userId } = ctx;
    const accounts = await this.accountsFor(manager, storeId, [
      'CASH',
      'CASH_SHORTAGE',
      'CASH_OVERAGE',
    ]);

    const rows: Row[] = await manager.query(
      `
      SELECT se.id::text AS id, se.difference_amount,
             (se.closed_at AT TIME ZONE $4)::date::text AS entry_date,
             cr.name AS register_name
        FROM cash_register_sessions se
        JOIN cash_registers cr  ON cr.id = se.cash_register_id
        JOIN store_branches b   ON b.id = cr.store_branch_id
       WHERE b.store_id = $1
         AND se.status = 'CLOSED'
         AND se.closed_at IS NOT NULL
         AND se.difference_amount <> 0
         AND (se.closed_at AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
         AND NOT EXISTS (
           SELECT 1 FROM journal_entries e
            WHERE e.store_id = $1
              AND e.source_type = 'CASH_SESSION' AND e.source_id = se.id::text
         )
       ORDER BY se.id
      `,
      [storeId, from, to, timezone],
    );

    let posted = 0;
    let skipped = 0;
    let amount = 0;

    for (const row of rows) {
      const difference = money(row.difference_amount);
      const absolute = Math.abs(difference);
      if (absolute === 0) {
        skipped += 1;
        continue;
      }

      // Negativo es faltante: contado menos que esperado. Va a gasto.
      const isShortage = difference < 0;

      const written = await this.write(manager, {
        storeId,
        journalCode: 'CAJ',
        date: row.entry_date as string,
        description: isShortage
          ? `Faltante del arqueo de ${row.register_name}`
          : `Sobrante del arqueo de ${row.register_name}`,
        sourceType: 'CASH_SESSION',
        sourceId: row.id,
        reference: null,
        lines: isShortage
          ? [
              { accountId: accounts.CASH_SHORTAGE, debit: absolute, credit: 0 },
              { accountId: accounts.CASH, debit: 0, credit: absolute },
            ]
          : [
              { accountId: accounts.CASH, debit: absolute, credit: 0 },
              { accountId: accounts.CASH_OVERAGE, debit: 0, credit: absolute },
            ],
        userId,
      });

      if (written !== null) {
        posted += 1;
        amount += absolute;
      } else {
        skipped += 1;
      }
    }

    return { posted, skipped, amount };
  }

  /**
   * Un ajuste de inventario: el conteo manda.
   *
   * Lo que falta se va a merma y lo que sobra vuelve al activo. Se contabiliza
   * el ajuste **entero en un asiento**, no artículo por artículo: en un conteo
   * de trescientas referencias, trescientos asientos hacen el libro diario
   * ilegible y no dicen nada que el documento del ajuste no diga mejor.
   */
  private async postAdjustments(manager: EntityManager, ctx: PostingContext) {
    const { storeId, timezone, from, to, userId } = ctx;
    const accounts = await this.accountsFor(manager, storeId, [
      'INVENTORY',
      'INVENTORY_ADJUSTMENT',
    ]);

    const rows: Row[] = await manager.query(
      `
      SELECT a.id::text AS id, a.adjustment_number, a.reason,
             (coalesce(a.posted_at, a.created_at) AT TIME ZONE $4)::date::text AS entry_date,
             coalesce(sum(i.difference_quantity * coalesce(i.unit_cost, 0)), 0) AS net
        FROM inventory_adjustments a
        LEFT JOIN inventory_adjustment_items i ON i.adjustment_id = a.id
       WHERE a.store_id = $1
         AND a.status = 'POSTED'
         AND (coalesce(a.posted_at, a.created_at) AT TIME ZONE $4)::date
               BETWEEN $2::date AND $3::date
         AND NOT EXISTS (
           SELECT 1 FROM journal_entries e
            WHERE e.store_id = a.store_id
              AND e.source_type = 'INVENTORY_ADJUSTMENT' AND e.source_id = a.id::text
         )
       GROUP BY a.id, a.adjustment_number, a.reason, a.posted_at, a.created_at
       ORDER BY a.id
      `,
      [storeId, from, to, timezone],
    );

    let posted = 0;
    let skipped = 0;
    let amount = 0;

    for (const row of rows) {
      const net = money(row.net);
      const absolute = Math.abs(net);
      if (cents(absolute) === 0) {
        skipped += 1;
        continue;
      }

      // Positivo: el conteo encontró más de lo que decía el sistema, así que
      // entra mercadería al activo.
      const isSurplus = net > 0;

      const written = await this.write(manager, {
        storeId,
        journalCode: 'INV',
        date: row.entry_date as string,
        description: `Ajuste ${row.adjustment_number}${row.reason ? ` — ${row.reason}` : ''}`,
        sourceType: 'INVENTORY_ADJUSTMENT',
        sourceId: row.id,
        reference: row.adjustment_number,
        lines: isSurplus
          ? [
              { accountId: accounts.INVENTORY, debit: absolute, credit: 0 },
              {
                accountId: accounts.INVENTORY_ADJUSTMENT,
                debit: 0,
                credit: absolute,
              },
            ]
          : [
              {
                accountId: accounts.INVENTORY_ADJUSTMENT,
                debit: absolute,
                credit: 0,
              },
              { accountId: accounts.INVENTORY, debit: 0, credit: absolute },
            ],
        userId,
      });

      if (written !== null) {
        posted += 1;
        amount += absolute;
      } else {
        skipped += 1;
      }
    }

    return { posted, skipped, amount };
  }

  // ─── El escritor ──────────────────────────────────────────────────────────

  /**
   * Escribe un asiento, o no escribe nada.
   *
   * Comprueba tres cosas antes de insertar: que cuadre, que el período esté
   * abierto y que ese documento no esté ya contabilizado. La tercera se apoya
   * en el índice único de la base y no en la comprobación previa, que es solo
   * un atajo para no intentar el insert.
   *
   * Devuelve **el id del asiento** que escribió, o `null` cuando el documento
   * ya tenía uno —no es un error, es el caso normal de volver a barrer un mes—.
   * Lanza cuando el asiento está mal, que sí lo es.
   *
   * Devuelve el id y no un booleano porque quien lo llama suele necesitarlo:
   * la liquidación de comisiones guarda a qué asiento fue, y la reversión de un
   * asiento necesita enlazar los dos. Deducirlo después con un
   * `ORDER BY id DESC LIMIT 1` funciona hasta que dos peticiones escriben a la
   * vez.
   */
  async write(
    manager: EntityManager,
    input: {
      storeId: number;
      journalCode: string;
      date: string;
      description: string;
      sourceType: string | null;
      sourceId: string | null;
      reference: string | null;
      lines: Line[];
      userId: number;
      /** Un asiento manual nace en borrador; los del motor nacen asentados. */
      asDraft?: boolean;
    },
  ): Promise<number | null> {
    const debits = input.lines.reduce(
      (sum, line) => sum + cents(line.debit),
      0,
    );
    const credits = input.lines.reduce(
      (sum, line) => sum + cents(line.credit),
      0,
    );

    if (debits !== credits) {
      throw new BadRequestException(
        `El asiento de ${input.description} no cuadra: cargos ${(debits / 100).toFixed(2)} contra abonos ${(credits / 100).toFixed(2)}. No se escribió nada.`,
      );
    }
    if (debits === 0) {
      throw new BadRequestException(
        `El asiento de ${input.description} suma cero. Un asiento sin importe no dice nada.`,
      );
    }
    if (input.lines.some((line) => line.debit < 0 || line.credit < 0)) {
      throw new BadRequestException(
        `El asiento de ${input.description} tiene una línea en negativo. Un cargo negativo es un abono: escribilo del lado que le toca.`,
      );
    }
    if (input.lines.some((line) => line.debit > 0 && line.credit > 0)) {
      throw new BadRequestException(
        `El asiento de ${input.description} tiene una línea cargada y abonada a la vez.`,
      );
    }

    const period = await this.setup.ensurePeriod(
      manager,
      input.storeId,
      input.date,
    );
    if (period.status !== AccountingPeriodStatus.OPEN) {
      throw new ConflictException(
        `El período de ${input.date} está cerrado. Reabrilo o asentá el ajuste en el período abierto.`,
      );
    }

    // Las cuentas de control no reciben movimientos.
    const blocked: Row[] = await manager.query(
      `SELECT code, name FROM accounts
        WHERE id = ANY($1::bigint[]) AND allow_manual_entries = false`,
      [input.lines.map((line) => line.accountId)],
    );
    if (blocked.length > 0) {
      throw new BadRequestException(
        `La cuenta ${blocked[0].code} ${blocked[0].name} es de control y no recibe movimientos. Elegí una cuenta de detalle.`,
      );
    }

    const [journal]: Row[] = await manager.query(
      `SELECT id::text AS id, code FROM accounting_journals
        WHERE store_id = $1 AND code = $2 AND is_active = true`,
      [input.storeId, input.journalCode],
    );
    if (!journal) {
      throw new BadRequestException(
        `No existe el diario ${input.journalCode}. Volvé a activar la contabilidad.`,
      );
    }

    // El número provisional lleva el uuid porque `(store_id, entry_number)` es
    // único y hace falta algo irrepetible para poder insertar antes de conocer
    // el id. Se corrige en el UPDATE de abajo, dentro de la misma transacción,
    // así que nunca queda un "TMP" visible.
    const entryUuid = uuidv4();
    const inserted: Row[] = await manager.query(
      `INSERT INTO journal_entries
         (uuid, store_id, accounting_period_id, journal_id, entry_number,
          entry_date, description, status, source_type, source_id,
          posted_by, posted_at, created_by)
       VALUES ($1::uuid, $2, $3, $4, 'TMP-' || $1::text, $5::date, $6,
               $7::journal_entry_status, $8, $9, $10, $11, $12)
       ON CONFLICT (store_id, source_type, source_id)
         WHERE source_id IS NOT NULL
         DO NOTHING
       RETURNING id::text AS id`,
      [
        entryUuid,
        input.storeId,
        period.id,
        Number(journal.id),
        input.date,
        input.description,
        input.asDraft ? 'DRAFT' : 'POSTED',
        input.sourceType,
        input.sourceId,
        input.asDraft ? null : input.userId,
        input.asDraft ? null : new Date(),
        input.userId,
      ],
    );

    // Sin fila devuelta, el índice único rechazó el insert: ya estaba
    // contabilizado. No es un error.
    if (inserted.length === 0) return null;

    const entryId = Number(inserted[0].id);

    await manager.query(
      `UPDATE journal_entries
          SET entry_number = $2 || '-' || lpad(id::text, 6, '0')
        WHERE id = $1`,
      [entryId, journal.code],
    );

    let lineNumber = 0;
    for (const line of input.lines) {
      lineNumber += 1;
      await manager.query(
        `INSERT INTO journal_entry_lines
           (journal_entry_id, account_id, line_number, description,
            debit, credit, customer_id, supplier_id, employee_id, reference)
         VALUES ($1, $2, $3, $4, $5::numeric, $6::numeric, $7, $8, $9, $10)`,
        [
          entryId,
          line.accountId,
          lineNumber,
          line.description ?? input.description,
          line.debit,
          line.credit,
          line.customerId ?? null,
          line.supplierId ?? null,
          line.employeeId ?? null,
          line.reference ?? input.reference,
        ],
      );
    }

    // El documento guarda a qué asiento fue, para poder ir del uno al otro.
    await this.linkSource(manager, input.sourceType, input.sourceId, entryId);

    return entryId;
  }

  /**
   * Escribe el contrario de un asiento: las mismas líneas con cargos y abonos
   * cambiados, fechado hoy en la zona de la tienda, y enlazado al original por
   * `reversed_entry_id`. No valida estado ni "ya revertido": eso es del
   * llamador, porque la política difiere (error en la reversa manual, no-op en
   * la anulación de una venta).
   *
   * Devuelve `null` si `write` no insertó (el índice único ya tenía ese origen).
   */
  async writeReversal(
    manager: EntityManager,
    original: { id: number; storeId: number; entryNumber: string },
    input: {
      journalCode: string;
      description: string;
      sourceType: string | null;
      sourceId: string | null;
      reference: string | null;
      userId: number;
    },
  ): Promise<{ id: number; entryNumber: string } | null> {
    const lines: Row[] = await manager.query(
      `SELECT account_id::text AS account_id, debit, credit, description,
              customer_id::text AS customer_id, supplier_id::text AS supplier_id,
              employee_id::text AS employee_id, reference
         FROM journal_entry_lines
        WHERE journal_entry_id = $1
        ORDER BY line_number`,
      [original.id],
    );

    const today = await this.setup.todayInStore(original.storeId, manager);

    const reversalId = await this.write(manager, {
      storeId: original.storeId,
      journalCode: input.journalCode,
      date: today,
      description: input.description,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      reference: input.reference,
      // Los lados cambiados: lo que era cargo pasa a abono.
      lines: lines.map((line) => ({
        accountId: Number(line.account_id),
        debit: money(line.credit),
        credit: money(line.debit),
        description: line.description ?? undefined,
        customerId: line.customer_id ? Number(line.customer_id) : null,
        supplierId: line.supplier_id ? Number(line.supplier_id) : null,
        employeeId: line.employee_id ? Number(line.employee_id) : null,
        reference: line.reference,
      })),
      userId: input.userId,
    });
    if (reversalId === null) return null;

    await manager.query(
      `UPDATE journal_entries
          SET reversed_entry_id = $2, updated_at = now()
        WHERE id = $1`,
      [reversalId, original.id],
    );
    const [reversal]: Row[] = await manager.query(
      `SELECT entry_number FROM journal_entries WHERE id = $1`,
      [reversalId],
    );

    return { id: reversalId, entryNumber: reversal.entry_number as string };
  }

  /**
   * Revierte el asiento `SALE` de una venta que se anula, con el `manager` de
   * la anulación para que sea atómico con ella.
   *
   * Devuelve `null` cuando no hay nada que revertir: la venta no se
   * contabilizó, ya estaba revertida o ya existía su `SALE_CANCEL`.
   */
  async reverseSaleEntry(
    manager: EntityManager,
    input: {
      storeId: number;
      saleId: number;
      saleNumber: string;
      reason: string;
      userId: number;
    },
  ): Promise<{ id: number; entryNumber: string } | null> {
    const [original]: Row[] = await manager.query(
      `SELECT id::text AS id, entry_number, status
         FROM journal_entries
        WHERE store_id = $1 AND source_type = 'SALE' AND source_id = $2::text
          FOR UPDATE`,
      [input.storeId, input.saleId],
    );
    if (!original) return null;

    if (original.status !== 'POSTED') {
      throw new ConflictException(
        `El asiento ${original.entry_number} de esta venta está en ${original.status}; revisalo en contabilidad antes de anular.`,
      );
    }

    const [alreadyReversed]: Row[] = await manager.query(
      `SELECT 1 AS found FROM journal_entries
        WHERE reversed_entry_id = $1 AND status = 'POSTED'`,
      [Number(original.id)],
    );
    if (alreadyReversed) return null;

    const today = await this.setup.todayInStore(input.storeId, manager);
    const period = await this.setup.ensurePeriod(manager, input.storeId, today);
    if (period.status !== AccountingPeriodStatus.OPEN) {
      throw new ConflictException(
        `No se puede anular: el período contable de ${today} está cerrado. Pedile al contador que lo reabra.`,
      );
    }

    return this.writeReversal(
      manager,
      {
        id: Number(original.id),
        storeId: input.storeId,
        entryNumber: original.entry_number as string,
      },
      {
        journalCode: 'VEN',
        description: `Anulación de la venta ${input.saleNumber}: ${input.reason}`,
        sourceType: 'SALE_CANCEL',
        sourceId: String(input.saleId),
        reference: input.saleNumber,
        userId: input.userId,
      },
    );
  }

  /** Deja el documento apuntando a su asiento, cuando la tabla lo permite. */
  private async linkSource(
    manager: EntityManager,
    sourceType: string | null,
    sourceId: string | null,
    entryId: number,
  ): Promise<void> {
    if (!sourceType || !sourceId) return;
    const table: Record<string, string> = {
      SALE: 'sales',
      PURCHASE: 'purchases',
      EXPENSE: 'expenses',
    };
    const target = table[sourceType];
    if (!target) return;
    await manager.query(
      `UPDATE ${target} SET accounting_journal_entry_id = $1 WHERE id = $2`,
      [entryId, Number(sourceId)],
    );
  }

  /** Resuelve varios códigos de enlace de una vez. */
  private async accountsFor(
    manager: EntityManager,
    storeId: number,
    codes: string[],
  ): Promise<Record<string, number>> {
    const rows: Row[] = await manager.query(
      `SELECT mapping_code, account_id::text AS account_id
         FROM accounting_account_mappings
        WHERE store_id = $1 AND mapping_code = ANY($2::text[])
          AND is_active = true`,
      [storeId, codes],
    );

    const found: Record<string, number> = {};
    for (const row of rows) {
      found[row.mapping_code as string] = Number(row.account_id);
    }

    const missing = codes.filter((code) => found[code] === undefined);
    if (missing.length > 0) {
      throw new BadRequestException(
        `Faltan enlaces contables: ${missing.join(', ')}. Volvé a activar la contabilidad para sembrar los que falten.`,
      );
    }
    return found;
  }
}
