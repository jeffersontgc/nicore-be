import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import {
  InventoryAdjustmentStatus,
  InventoryMovementType,
  InventoryTransferStatus,
} from '../../utils/enums';
import {
  AdjustmentRow,
  AdjustmentsPaginated,
  DocumentLineRow,
  LedgerPaginated,
  LedgerRow,
  StockPaginated,
  StockRow,
  TransferRow,
  TransfersPaginated,
} from '../models/inventory-views';
import {
  FetchInventoryDocumentsArgs,
  FetchLedgerArgs,
  FetchStockArgs,
} from '../dto/fetch-inventory-views.args';

type Row = Record<string, string | null>;

/** Página vacía con la forma que espera GraphQL. */
const emptyPage = <T>(page: number, take: number, data: T[], total: number) => {
  const lastPage = Math.ceil(total / take) || 1;
  return {
    data,
    total,
    currentPage: page,
    prevPage: page - 1 < 1 ? null : page - 1,
    nextPage: page + 1 > lastPage ? null : page + 1,
    lastPage,
  };
};

/**
 * Las vistas del inventario.
 *
 * Todo aquí es **SQL plano y una consulta por pantalla**. Es deliberado y no
 * pereza: las cuatro pantallas de inventario cruzan las mismas cinco tablas
 * —saldo, variante, producto, categoría y sucursal— y devuelven una fila de
 * texto. Con relaciones, cada fila arrastra el producto entero y el saldo pide
 * su propio viaje; con quinientas variantes en dos sucursales eso son mil
 * objetos anidados para pintar una tabla.
 *
 * Va aparte de `InventoryService`, que sigue sirviendo las consultas por
 * entidad que usan otros módulos.
 */
@Injectable()
export class InventoryViewsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ─── Existencias ──────────────────────────────────────────────────────────

  /**
   * Los saldos, con su valor.
   *
   * Sale de `product_variants` con el saldo en `LEFT JOIN` y no al revés: una
   * variante que nunca se movió en la sucursal no tiene fila de inventario, y
   * partir del saldo la haría desaparecer justo cuando más importa —el producto
   * nuevo que hay que reponer aparece con cero, no desaparece—.
   */
  async findStock(
    scope: TenantScope,
    args: FetchStockArgs,
  ): Promise<StockPaginated> {
    const {
      page,
      take,
      branchUuid,
      search,
      categoryUuid,
      lowStock,
      outOfStock,
    } = args;
    const skip = (page - 1) * take;

    // El filtro se comparte entre la página, el conteo y el total, así que solo
    // usa parámetros que las tres consultas referencian.
    const where = `
        v.store_id = ANY($1::bigint[])
    AND v.deleted_at IS NULL
    AND v.status = 'ACTIVE'
    AND p.deleted_at IS NULL
    AND b.deleted_at IS NULL
    AND ($2::uuid IS NULL OR b.uuid = $2::uuid)
    AND ($3::uuid IS NULL OR c.uuid = $3::uuid)
    AND (
      $4::text IS NULL
      OR p.name ILIKE '%' || $4 || '%'
      OR v.sku ILIKE '%' || $4 || '%'
      OR EXISTS (
        SELECT 1 FROM product_barcodes bc
         WHERE bc.product_variant_id = v.id AND bc.barcode = $4
      )
    )
    AND (
      $5::boolean IS NOT TRUE
      OR coalesce(bal.quantity, 0) <= CASE
           WHEN coalesce(bal.minimum_stock, 0) > 0 THEN bal.minimum_stock
           ELSE 5
         END
    )
    AND ($6::boolean IS NOT TRUE OR coalesce(bal.quantity, 0) <= 0)`;

    const from = `
        FROM product_variants v
        JOIN products p        ON p.id = v.product_id
        JOIN store_branches b  ON b.store_id = v.store_id
        LEFT JOIN categories c ON c.id = p.category_id
        LEFT JOIN units u      ON u.id = v.unit_id
        LEFT JOIN inventory_balances bal
               ON bal.product_variant_id = v.id AND bal.store_branch_id = b.id`;

    const params = [
      scope.effectiveStoreIds,
      branchUuid ?? null,
      categoryUuid ?? null,
      search?.trim() || null,
      lowStock ?? null,
      outOfStock ?? null,
    ];

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT v.uuid::text  AS variant_uuid,
             p.uuid::text  AS product_uuid,
             p.name        AS product_name,
             v.name        AS variant_name,
             v.sku         AS sku,
             coalesce(u.abbreviation, u.code, 'u') AS unit,
             c.name        AS category_name,
             b.uuid::text  AS branch_uuid,
             b.name        AS branch_name,
             coalesce(bal.quantity, 0)           AS quantity,
             coalesce(bal.reserved_quantity, 0)  AS reserved_quantity,
             coalesce(bal.available_quantity, 0) AS available_quantity,
             coalesce(bal.minimum_stock, 0)      AS minimum_stock,
             coalesce(bal.reorder_quantity, 0)   AS reorder_quantity,
             coalesce(bal.average_cost, v.cost_price, 0) AS average_cost,
             coalesce(bal.quantity, 0) * coalesce(bal.average_cost, v.cost_price, 0) AS stock_value,
             bal.updated_at AS updated_at
      ${from}
       WHERE ${where}
       ORDER BY coalesce(bal.quantity, 0) ASC, p.name, v.sku
       LIMIT $7 OFFSET $8
      `,
      [...params, take, skip],
    );

    const [totals]: Array<{ total: string; value: string }> =
      await this.dataSource.query(
        `
      SELECT count(*) AS total,
             coalesce(sum(coalesce(bal.quantity, 0) * coalesce(bal.average_cost, v.cost_price, 0)), 0) AS value
      ${from}
       WHERE ${where}
      `,
        params,
      );

    const total = Number(totals.total);

    return {
      ...emptyPage(
        page,
        take,
        rows.map((row) => this.toStockRow(row)),
        total,
      ),
      totalValue: Number(totals.value),
    };
  }

  // ─── Libro ────────────────────────────────────────────────────────────────

  /**
   * El libro de movimientos.
   *
   * Cada fila trae **de qué documento salió**: el número de la venta, del ajuste
   * o del traslado. Sin eso el libro dice que salieron tres unidades y no por
   * qué, que es justo la pregunta que lleva a alguien a abrirlo.
   */
  async findLedger(
    scope: TenantScope,
    args: FetchLedgerArgs,
  ): Promise<LedgerPaginated> {
    const {
      page,
      take,
      branchUuid,
      variantUuid,
      movementType,
      search,
      from,
      to,
    } = args;
    const skip = (page - 1) * take;

    const where = `
        m.store_id = ANY($1::bigint[])
    AND ($2::uuid IS NULL OR b.uuid = $2::uuid)
    AND ($3::uuid IS NULL OR v.uuid = $3::uuid)
    AND ($4::text IS NULL OR m.movement_type::text = $4)
    AND (
      $5::text IS NULL
      OR p.name ILIKE '%' || $5 || '%'
      OR v.sku ILIKE '%' || $5 || '%'
    )
    AND ($6::date IS NULL OR m.created_at >= $6::date)
    AND ($7::date IS NULL OR m.created_at < ($7::date + interval '1 day'))`;

    const fromClause = `
        FROM inventory_movements m
        JOIN product_variants v ON v.id = m.product_variant_id
        JOIN products p         ON p.id = v.product_id
        JOIN store_branches b   ON b.id = m.store_branch_id
        LEFT JOIN users usr     ON usr.id = m.created_by`;

    const params = [
      scope.effectiveStoreIds,
      branchUuid ?? null,
      variantUuid ?? null,
      movementType ?? null,
      search?.trim() || null,
      from ?? null,
      to ?? null,
    ];

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT m.uuid::text  AS uuid,
             m.movement_type::text AS movement_type,
             m.quantity, m.quantity_before, m.quantity_after, m.unit_cost,
             p.name AS product_name,
             v.sku  AS sku,
             b.name AS branch_name,
             NULLIF(btrim(concat_ws(' ', usr.firstname, usr.lastname)), '') AS user_name,
             coalesce(
               (SELECT s.sale_number FROM sale_items si
                  JOIN sales s ON s.id = si.sale_id
                 WHERE si.id = m.sale_item_id),
               (SELECT a.adjustment_number FROM inventory_adjustment_items ai
                  JOIN inventory_adjustments a ON a.id = ai.adjustment_id
                 WHERE ai.id = m.adjustment_item_id),
               (SELECT t.transfer_number FROM stock_transfer_items ti
                  JOIN stock_transfers t ON t.id = ti.transfer_id
                 WHERE ti.id = m.transfer_item_id),
               (SELECT r.receipt_number FROM purchase_receipt_items ri
                  JOIN purchase_receipts r ON r.id = ri.purchase_receipt_id
                 WHERE ri.id = m.purchase_receipt_item_id),
               (SELECT pr.return_number FROM purchase_return_items pri
                  JOIN purchase_returns pr ON pr.id = pri.purchase_return_id
                 WHERE pri.id = m.purchase_return_item_id)
             ) AS document_number,
             m.created_at
      ${fromClause}
       WHERE ${where}
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT $8 OFFSET $9
      `,
      [...params, take, skip],
    );

    const [count]: Array<{ total: string }> = await this.dataSource.query(
      `SELECT count(*) AS total ${fromClause} WHERE ${where}`,
      params,
    );

    return emptyPage(
      page,
      take,
      rows.map((row): LedgerRow => ({
        uuid: row.uuid as string,
        movementType: row.movement_type as InventoryMovementType,
        quantity: Number(row.quantity),
        quantityBefore:
          row.quantity_before === null ? null : Number(row.quantity_before),
        quantityAfter:
          row.quantity_after === null ? null : Number(row.quantity_after),
        unitCost: row.unit_cost === null ? null : Number(row.unit_cost),
        productName: row.product_name as string,
        sku: row.sku as string,
        branchName: row.branch_name as string,
        userName: row.user_name,
        documentNumber: row.document_number,
        createdAt: new Date(row.created_at as string),
      })),
      Number(count.total),
    );
  }

  // ─── Ajustes ──────────────────────────────────────────────────────────────

  async findAdjustments(
    scope: TenantScope,
    args: FetchInventoryDocumentsArgs,
  ): Promise<AdjustmentsPaginated> {
    const { page, take, branchUuid, from, to } = args;
    const skip = (page - 1) * take;

    const where = `
        a.store_id = ANY($1::bigint[])
    AND ($2::uuid IS NULL OR b.uuid = $2::uuid)
    AND ($3::date IS NULL OR a.created_at >= $3::date)
    AND ($4::date IS NULL OR a.created_at < ($4::date + interval '1 day'))`;

    const params = [
      scope.effectiveStoreIds,
      branchUuid ?? null,
      from ?? null,
      to ?? null,
    ];

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT a.uuid::text AS uuid,
             a.adjustment_number,
             a.status::text AS status,
             a.reason,
             b.name AS branch_name,
             NULLIF(btrim(concat_ws(' ', usr.firstname, usr.lastname)), '') AS user_name,
             count(i.id)                                            AS line_count,
             count(i.id) FILTER (WHERE i.difference_quantity <> 0)  AS changed_count,
             coalesce(sum(i.difference_quantity), 0)                AS net_difference,
             coalesce(sum(i.difference_quantity * coalesce(i.unit_cost, 0)), 0) AS value_difference,
             a.created_at
        FROM inventory_adjustments a
        JOIN store_branches b ON b.id = a.store_branch_id
        LEFT JOIN users usr   ON usr.id = a.created_by
        LEFT JOIN inventory_adjustment_items i ON i.adjustment_id = a.id
       WHERE ${where}
       GROUP BY a.id, b.name, usr.firstname, usr.lastname
       ORDER BY a.created_at DESC
       LIMIT $5 OFFSET $6
      `,
      [...params, take, skip],
    );

    const [count]: Array<{ total: string }> = await this.dataSource.query(
      `SELECT count(*) AS total
         FROM inventory_adjustments a
         JOIN store_branches b ON b.id = a.store_branch_id
        WHERE ${where}`,
      params,
    );

    return emptyPage(
      page,
      take,
      rows.map((row): AdjustmentRow => ({
        uuid: row.uuid as string,
        adjustmentNumber: row.adjustment_number as string,
        status: row.status as InventoryAdjustmentStatus,
        reason: row.reason,
        branchName: row.branch_name as string,
        userName: row.user_name,
        lineCount: Number(row.line_count),
        changedCount: Number(row.changed_count),
        netDifference: Number(row.net_difference),
        valueDifference: Number(row.value_difference),
        createdAt: new Date(row.created_at as string),
      })),
      Number(count.total),
    );
  }

  /** Las líneas de un ajuste, listas para pintar. */
  async findAdjustmentLines(
    scope: TenantScope,
    uuid: string,
  ): Promise<DocumentLineRow[]> {
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT v.uuid::text AS variant_uuid,
             p.name AS product_name,
             v.sku  AS sku,
             coalesce(u.abbreviation, u.code, 'u') AS unit,
             i.system_quantity     AS expected,
             i.counted_quantity    AS actual,
             0                     AS received,
             i.difference_quantity AS difference,
             i.reason
        FROM inventory_adjustment_items i
        JOIN inventory_adjustments a ON a.id = i.adjustment_id
        JOIN product_variants v      ON v.id = i.product_variant_id
        JOIN products p              ON p.id = v.product_id
        LEFT JOIN units u            ON u.id = v.unit_id
       WHERE a.uuid = $1::uuid AND a.store_id = ANY($2::bigint[])
       ORDER BY p.name, v.sku
      `,
      [uuid, scope.effectiveStoreIds],
    );
    if (rows.length === 0) {
      await this.assertDocumentExists('inventory_adjustments', scope, uuid);
    }
    return rows.map((row) => this.toLineRow(row));
  }

  // ─── Traslados ────────────────────────────────────────────────────────────

  async findTransfers(
    scope: TenantScope,
    args: FetchInventoryDocumentsArgs,
  ): Promise<TransfersPaginated> {
    const { page, take, branchUuid, status, from, to } = args;
    const skip = (page - 1) * take;

    // La sucursal filtra por **cualquiera de los dos extremos**: quien la
    // consulta quiere ver tanto lo que le sale como lo que le llega.
    const where = `
        t.store_id = ANY($1::bigint[])
    AND ($2::uuid IS NULL OR src.uuid = $2::uuid OR dst.uuid = $2::uuid)
    AND ($3::text IS NULL OR t.status::text = $3)
    AND ($4::date IS NULL OR t.created_at >= $4::date)
    AND ($5::date IS NULL OR t.created_at < ($5::date + interval '1 day'))`;

    const fromClause = `
        FROM stock_transfers t
        JOIN store_branches src ON src.id = t.source_branch_id
        JOIN store_branches dst ON dst.id = t.destination_branch_id`;

    const params = [
      scope.effectiveStoreIds,
      branchUuid ?? null,
      status ?? null,
      from ?? null,
      to ?? null,
    ];

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT t.uuid::text AS uuid,
             t.transfer_number,
             t.status::text AS status,
             src.name AS source_branch_name,
             dst.name AS destination_branch_name,
             count(i.id) AS line_count,
             coalesce(sum(i.requested_quantity), 0) AS requested_total,
             coalesce(sum(i.shipped_quantity), 0)   AS shipped_total,
             coalesce(sum(i.received_quantity), 0)  AS received_total,
             t.notes, t.shipped_at, t.received_at, t.created_at
      ${fromClause}
        LEFT JOIN stock_transfer_items i ON i.transfer_id = t.id
       WHERE ${where}
       GROUP BY t.id, src.name, dst.name
       ORDER BY t.created_at DESC
       LIMIT $6 OFFSET $7
      `,
      [...params, take, skip],
    );

    const [count]: Array<{ total: string }> = await this.dataSource.query(
      `SELECT count(*) AS total ${fromClause} WHERE ${where}`,
      params,
    );

    return emptyPage(
      page,
      take,
      rows.map((row): TransferRow => ({
        uuid: row.uuid as string,
        transferNumber: row.transfer_number as string,
        status: row.status as InventoryTransferStatus,
        sourceBranchName: row.source_branch_name as string,
        destinationBranchName: row.destination_branch_name as string,
        lineCount: Number(row.line_count),
        requestedTotal: Number(row.requested_total),
        shippedTotal: Number(row.shipped_total),
        receivedTotal: Number(row.received_total),
        notes: row.notes,
        shippedAt: row.shipped_at ? new Date(row.shipped_at) : null,
        receivedAt: row.received_at ? new Date(row.received_at) : null,
        createdAt: new Date(row.created_at as string),
      })),
      Number(count.total),
    );
  }

  /** Las líneas de un traslado: lo pedido, lo enviado y lo que llegó. */
  async findTransferLines(
    scope: TenantScope,
    uuid: string,
  ): Promise<DocumentLineRow[]> {
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT v.uuid::text AS variant_uuid,
             p.name AS product_name,
             v.sku  AS sku,
             coalesce(u.abbreviation, u.code, 'u') AS unit,
             i.requested_quantity AS expected,
             i.shipped_quantity   AS actual,
             i.received_quantity  AS received,
             (i.received_quantity - i.shipped_quantity) AS difference,
             NULL AS reason
        FROM stock_transfer_items i
        JOIN stock_transfers t  ON t.id = i.transfer_id
        JOIN product_variants v ON v.id = i.product_variant_id
        JOIN products p         ON p.id = v.product_id
        LEFT JOIN units u       ON u.id = v.unit_id
       WHERE t.uuid = $1::uuid AND t.store_id = ANY($2::bigint[])
       ORDER BY p.name, v.sku
      `,
      [uuid, scope.effectiveStoreIds],
    );
    if (rows.length === 0) {
      await this.assertDocumentExists('stock_transfers', scope, uuid);
    }
    return rows.map((row) => this.toLineRow(row));
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  /**
   * Un documento sin líneas y uno que no existe se ven igual desde fuera: los
   * dos devuelven una lista vacía. Se distinguen aquí para que el segundo diga
   * "no encontrado" en vez de fingir un documento vacío.
   */
  private async assertDocumentExists(
    table: 'inventory_adjustments' | 'stock_transfers',
    scope: TenantScope,
    uuid: string,
  ): Promise<void> {
    const [row] = await this.dataSource.query<Array<{ id: string }>>(
      `SELECT id FROM ${table} WHERE uuid = $1::uuid AND store_id = ANY($2::bigint[])`,
      [uuid, scope.effectiveStoreIds],
    );
    if (!row) throw new NotFoundException(`Documento ${uuid} no encontrado`);
  }

  private toStockRow(row: Row): StockRow {
    return {
      variantUuid: row.variant_uuid as string,
      productUuid: row.product_uuid as string,
      productName: row.product_name as string,
      variantName: row.variant_name,
      sku: row.sku as string,
      unit: row.unit as string,
      categoryName: row.category_name,
      branchUuid: row.branch_uuid as string,
      branchName: row.branch_name as string,
      quantity: Number(row.quantity),
      reservedQuantity: Number(row.reserved_quantity),
      availableQuantity: Number(row.available_quantity),
      minimumStock: Number(row.minimum_stock),
      reorderQuantity: Number(row.reorder_quantity),
      averageCost: Number(row.average_cost),
      stockValue: Number(row.stock_value),
      updatedAt: row.updated_at ? new Date(row.updated_at) : null,
    };
  }

  private toLineRow(row: Row): DocumentLineRow {
    return {
      variantUuid: row.variant_uuid as string,
      productName: row.product_name as string,
      sku: row.sku as string,
      unit: row.unit as string,
      expected: Number(row.expected),
      actual: Number(row.actual),
      received: Number(row.received),
      difference: Number(row.difference),
      reason: row.reason,
    };
  }
}
