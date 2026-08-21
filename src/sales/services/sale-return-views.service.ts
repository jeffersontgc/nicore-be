import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchSaleReturnsArgs } from '../dto/fetch-sale-returns.args';
import {
  ReturnableLine,
  ReturnableSale,
  SaleReturnRow,
  SaleReturnsView,
} from '../models/sale-return-views';

type Row = Record<string, string | null>;

const num = (value: unknown): number => Number(value ?? 0);
const money = (value: unknown): number => Math.round(num(value) * 100) / 100;
const date = (value: string | null): Date | null =>
  value === null ? null : new Date(value);

/**
 * Las lecturas de la devolución de venta.
 *
 * Dos consultas, y cada una existe porque sin ella la pantalla tendría que
 * adivinar:
 *
 * - **La venta lista para devolver**, con cuánto queda de cada línea. Sin el
 *   acumulado de lo ya devuelto, el mostrador ofrece cinco tubos de los que solo
 *   quedan tres y el error llega al confirmar.
 * - **El historial**, separando lo que salió de la caja de lo que solo bajó
 *   deuda. Son dos preguntas distintas —cuánto devolvimos y cuánta plata
 *   salió— y quien cuadra la gaveta necesita la segunda.
 */
@Injectable()
export class SaleReturnViewsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Busca una venta por su número y la devuelve lista para devolver.
   *
   * Por **número** y no por uuid porque es lo que el cliente trae impreso en el
   * ticket. Se admite el número suelto o con su prefijo: en el mostrador nadie
   * teclea `V-000123`, teclea `123`.
   */
  async findReturnable(
    scope: TenantScope,
    saleNumber: string,
  ): Promise<ReturnableSale | null> {
    const storeId = this.singleStoreId(scope);
    const needle = saleNumber.trim();
    if (needle.length === 0) return null;

    const [sale] = await this.dataSource.query<Row[]>(
      `
      SELECT s.uuid::text AS sale_uuid, s.id::text AS sale_id, s.sale_number,
             coalesce(s.completed_at, s.created_at) AS sold_at,
             s.status::text AS status,
             c.uuid::text AS customer_uuid,
             coalesce(NULLIF(btrim(concat_ws(' ', c.firstname, c.lastname)), ''),
                      c.business_name, s.customer_name) AS customer_name,
             NULLIF(btrim(concat_ws(' ', u.firstname, u.lastname)), '')
               AS seller_name,
             b.name AS branch_name,
             s.total, s.paid_total, s.credit_amount,
             -- Lo devuelto de la venta entera, en dinero.
             coalesce((
               SELECT sum(r.total) FROM sale_returns r
                WHERE r.sale_id = s.id AND r.status = 'COMPLETED'
             ), 0) AS returned_total,
             -- Lo que sigue debiendo de **esta** venta, con atribución FIFO: el
             -- cargo de la venta, menos lo que los abonos posteriores taparon.
             coalesce((
               SELECT greatest(0, least(t.amount,
                        acc.current_balance - coalesce((
                          SELECT sum(n.amount)
                            FROM customer_credit_transactions n
                           WHERE n.credit_account_id = t.credit_account_id
                             AND n.transaction_type = 'CHARGE'
                             AND (n.created_at, n.id) > (t.created_at, t.id)
                        ), 0)))
                 FROM customer_credit_transactions t
                 JOIN customer_credit_accounts acc
                   ON acc.id = t.credit_account_id
                WHERE t.transaction_type = 'CHARGE' AND t.sale_id = s.id
                ORDER BY t.id DESC LIMIT 1
             ), 0) AS owed
        FROM sales s
        JOIN store_branches b ON b.id = s.store_branch_id
        LEFT JOIN customers c ON c.id = s.customer_id
        LEFT JOIN users u ON u.id = s.created_by
       WHERE s.store_id = $1
         AND (s.sale_number = $2
              OR (
                -- El número, no el texto: "5" es la V-000005.
                $2 ~ '^[0-9]+$'
                AND NULLIF(regexp_replace(s.sale_number, '[^0-9]', '', 'g'), '')::bigint
                    = $2::bigint
              )
              OR s.sale_number ILIKE '%' || $2 || '%')
       -- **Lo más parecido primero, no lo más reciente.** En el mostrador se
       -- teclea "5" esperando la V-000005; comparando texto, la V-000265 ganaba
       -- por terminar en cinco, y por id ganaba por ser más nueva. Primero la
       -- coincidencia exacta, después la del mismo número, y al final la que
       -- simplemente lo contiene.
       ORDER BY CASE
                  WHEN s.sale_number = $2 THEN 0
                  WHEN $2 ~ '^[0-9]+$'
                   AND NULLIF(regexp_replace(s.sale_number, '[^0-9]', '', 'g'), '')::bigint
                       = $2::bigint THEN 1
                  ELSE 2
                END,
                s.id DESC
       LIMIT 1
      `,
      [storeId, needle],
    );

    if (!sale) return null;

    const lines = await this.dataSource.query<Row[]>(
      `
      SELECT si.uuid::text AS sale_item_uuid, si.product_name, si.sku,
             si.quantity, si.unit_price, si.total,
             coalesce((
               SELECT sum(ri.quantity)
                 FROM sale_return_items ri
                 JOIN sale_returns r ON r.id = ri.return_id
                WHERE ri.sale_item_id = si.id AND r.status = 'COMPLETED'
             ), 0) AS already_returned
        FROM sale_items si
       WHERE si.sale_id = $1
       ORDER BY si.id
      `,
      [Number(sale.sale_id)],
    );

    const mapped: ReturnableLine[] = lines.map((row) => {
      const sold = num(row.quantity);
      const already = num(row.already_returned);
      const lineTotal = money(row.total);

      return {
        saleItemUuid: row.sale_item_uuid as string,
        productName: row.product_name as string,
        sku: row.sku,
        soldQuantity: sold,
        alreadyReturned: already,
        returnable: Math.round((sold - already) * 1000) / 1000,
        unitPrice: money(row.unit_price),
        lineTotal,
        // Lo que pagó por unidad, no el precio de lista: con descuento de por
        // medio no son lo mismo, y el importe que anuncia la pantalla tiene que
        // ser el que el servidor va a escribir.
        refundPerUnit: sold > 0 ? money(lineTotal / sold) : 0,
      };
    });

    return {
      saleUuid: sale.sale_uuid as string,
      saleNumber: sale.sale_number as string,
      soldAt: date(sale.sold_at),
      status: sale.status as string,
      customerUuid: sale.customer_uuid,
      customerName: sale.customer_name,
      sellerName: sale.seller_name,
      branchName: sale.branch_name as string,
      total: money(sale.total),
      paidTotal: money(sale.paid_total),
      creditAmount: money(sale.credit_amount),
      owed: money(sale.owed),
      returnedTotal: money(sale.returned_total),
      lines: mapped,
      blockedReason: this.blockedReason(
        sale.status as string,
        mapped.every((line) => line.returnable <= 0),
      ),
    };
  }

  /**
   * Por qué no se puede devolver, si es el caso.
   *
   * Tres situaciones distintas y cada una se explica distinto. Devolver el motivo
   * desde el servidor y no dejar que la pantalla lo deduzca evita que un día
   * ofrezca el botón sobre una venta anulada.
   */
  private blockedReason(status: string, nothingLeft: boolean): string | null {
    if (status === 'CANCELLED') {
      return 'Esa venta está anulada: no hay nada que devolver.';
    }
    if (status === 'DRAFT') {
      return 'Esa venta está pausada, todavía no se cobró.';
    }
    if (nothingLeft) {
      return 'De esa venta ya se devolvió todo.';
    }
    return null;
  }

  /** El historial, con los totales del filtro y no de la página. */
  async findAll(
    scope: TenantScope,
    args: FetchSaleReturnsArgs,
  ): Promise<SaleReturnsView> {
    const storeId = this.singleStoreId(scope);

    const params: unknown[] = [storeId];
    const where: string[] = [`r.store_id = $1`];

    if (args.search) {
      params.push(`%${args.search.trim()}%`);
      where.push(
        `(r.return_number ILIKE $${params.length}
          OR s.sale_number ILIKE $${params.length}
          OR coalesce(NULLIF(btrim(concat_ws(' ', c.firstname, c.lastname)), ''),
                      c.business_name, '') ILIKE $${params.length})`,
      );
    }
    if (args.customerUuid) {
      params.push(args.customerUuid);
      where.push(`c.uuid = $${params.length}::uuid`);
    }
    if (args.from) {
      params.push(args.from);
      where.push(
        `(r.created_at AT TIME ZONE st.timezone)::date >= $${params.length}::date`,
      );
    }
    if (args.to) {
      params.push(args.to);
      where.push(
        `(r.created_at AT TIME ZONE st.timezone)::date <= $${params.length}::date`,
      );
    }
    if (args.cashOnly) where.push(`coalesce(efectivo.monto, 0) > 0`);
    if (args.againstDebtOnly) {
      where.push(
        `round(r.total - coalesce(efectivo.monto, 0)
                       - coalesce(otro.monto, 0), 2) > 0`,
      );
    }

    // El mismo `from` y el mismo `where` para las filas y para los totales: con
    // dos consultas distintas, el "1–25 de 48" y las cifras del encabezado
    // hablarían de conjuntos distintos.
    const from = `
      FROM sale_returns r
      JOIN sales s ON s.id = r.sale_id
      JOIN stores st ON st.id = r.store_id
      LEFT JOIN customers c ON c.id = r.customer_id
      LEFT JOIN users u ON u.id = r.created_by
      LEFT JOIN LATERAL (
        SELECT sum(p.amount) AS monto
          FROM sale_return_payments p
          JOIN payment_methods m ON m.id = p.payment_method_id
         WHERE p.return_id = r.id AND p.status = 'COMPLETED'
           AND m.type = 'CASH'
      ) efectivo ON true
      LEFT JOIN LATERAL (
        SELECT sum(p.amount) AS monto
          FROM sale_return_payments p
          JOIN payment_methods m ON m.id = p.payment_method_id
         WHERE p.return_id = r.id AND p.status = 'COMPLETED'
           AND m.type <> 'CASH'
      ) otro ON true
      LEFT JOIN LATERAL (
        SELECT count(*) AS lineas, coalesce(sum(ri.quantity), 0) AS cantidad
          FROM sale_return_items ri WHERE ri.return_id = r.id
      ) piezas ON true
      LEFT JOIN LATERAL (
        SELECT e.entry_number FROM journal_entries e
         WHERE e.store_id = r.store_id AND e.source_type = 'SALE_RETURN'
           AND e.source_id = r.id::text
         LIMIT 1
      ) asiento ON true
      WHERE ${where.join(' AND ')}
    `;

    const [totals] = await this.dataSource.query<Row[]>(
      `SELECT count(*)::text AS total,
              coalesce(sum(r.total), 0) AS monto,
              coalesce(sum(coalesce(efectivo.monto, 0)), 0) AS efectivo,
              coalesce(sum(r.total - coalesce(efectivo.monto, 0)
                                   - coalesce(otro.monto, 0)), 0) AS deuda,
              coalesce(sum(piezas.cantidad), 0) AS cantidad
       ${from}`,
      params,
    );

    const skip = (args.page - 1) * args.take;
    const rows = await this.dataSource.query<Row[]>(
      `SELECT r.uuid::text AS uuid, r.return_number, r.created_at,
              s.sale_number, s.uuid::text AS sale_uuid,
              coalesce(NULLIF(btrim(concat_ws(' ', c.firstname, c.lastname)), ''),
                       c.business_name) AS customer_name,
              NULLIF(btrim(concat_ws(' ', u.firstname, u.lastname)), '')
                AS created_by_name,
              piezas.lineas, piezas.cantidad,
              r.subtotal, r.tax_total, r.total,
              coalesce(efectivo.monto, 0) AS efectivo,
              coalesce(otro.monto, 0) AS otro,
              r.reason, r.status::text AS status,
              asiento.entry_number
       ${from}
       ORDER BY r.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, args.take, skip],
    );

    const total = Number(totals.total);

    return {
      data: rows.map((row): SaleReturnRow => {
        const amount = money(row.total);
        const cash = money(row.efectivo);
        const other = money(row.otro);

        return {
          uuid: row.uuid as string,
          returnNumber: row.return_number as string,
          createdAt: new Date(row.created_at as string),
          saleNumber: row.sale_number as string,
          saleUuid: row.sale_uuid,
          customerName: row.customer_name,
          createdByName: row.created_by_name,
          lineCount: Number(row.lineas ?? 0),
          quantity: num(row.cantidad),
          subtotal: money(row.subtotal),
          taxTotal: money(row.tax_total),
          total: amount,
          refundedInCash: cash,
          refundedByOther: other,
          againstDebt: money(amount - cash - other),
          reason: row.reason ?? '',
          status: row.status as string,
          journalEntryNumber: row.entry_number,
        };
      }),
      total,
      currentPage: args.page,
      lastPage: Math.ceil(total / args.take) || 1,
      filteredTotal: money(totals.monto),
      filteredCash: money(totals.efectivo),
      filteredAgainstDebt: money(totals.deuda),
      filteredQuantity: num(totals.cantidad),
    };
  }

  private singleStoreId(scope: TenantScope): number {
    const [storeId] = scope.effectiveStoreIds;
    if (!storeId || scope.effectiveStoreIds.length > 1) {
      throw new BadRequestException('Elegí una tienda.');
    }
    return storeId;
  }
}
