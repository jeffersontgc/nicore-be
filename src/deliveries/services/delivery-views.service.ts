import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { DeliveryStatus, DeliveryType } from '../../utils/enums';
import {
  DeliveryDateField,
  DeliveryOrder,
  FetchDeliveriesViewArgs,
  FetchDeliverySummaryArgs,
} from '../dto/fetch-delivery-views.args';
import {
  CourierRow,
  DeliveriesView,
  DeliveryDetail,
  DeliveryEventRow,
  DeliveryLineRow,
  DeliveryRow,
  DeliveryStatusCount,
  DeliverySummary,
} from '../models/delivery-views';
import { CLOSED_STATUSES, nextStatuses } from './delivery-flow';

type Row = Record<string, string | null>;

const paginate = <T>(page: number, take: number, data: T[], total: number) => {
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

const num = (value: string | null): number => Number(value ?? 0);
const maybeNum = (value: string | null): number | null =>
  value === null ? null : Number(value);
const date = (value: string | null): Date | null =>
  value ? new Date(value) : null;

/** Los estados abiertos, para el SQL. */
const OPEN_LIST = Object.values(DeliveryStatus)
  .filter((status) => !CLOSED_STATUSES.includes(status))
  .map((status) => `'${status}'`)
  .join(', ');

/**
 * Las pantallas de reparto.
 *
 * SQL plano, como en compras, inventario, proveedores y clientes: cada fila de
 * la pizarra cruza la entrega con su sucursal, su cliente, su venta, su
 * repartidor y sus artículos. Con relaciones serían cinco viajes por fila.
 *
 * **Un solo `where` para la lista y para los totales.** Es la única forma de
 * que "12 atrasadas" y las filas que se ven debajo cuenten lo mismo; dos
 * consultas con condiciones parecidas acaban divergiendo en el primer cambio.
 */
@Injectable()
export class DeliveryViewsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ─── La pizarra ───────────────────────────────────────────────────────────

  async findAll(
    scope: TenantScope,
    args: FetchDeliveriesViewArgs,
  ): Promise<DeliveriesView> {
    const { page, take } = args;
    const skip = (page - 1) * take;

    const { fromClause, where, params } = this.buildQuery(scope, args);

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT ${this.rowColumns()}
      ${fromClause}
       WHERE ${where}
       ORDER BY ${this.orderBy(args.order)}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}
      `,
      [...params, take, skip],
    );

    const [totals]: Array<Record<string, string>> = await this.dataSource.query(
      `
      SELECT count(*) AS total,
             count(*) FILTER (WHERE d.status IN (${OPEN_LIST})) AS open_count,
             count(*) FILTER (
               WHERE d.status IN (${OPEN_LIST})
                 AND d.scheduled_at IS NOT NULL
                 AND d.scheduled_at < CURRENT_TIMESTAMP
             ) AS overdue_count,
             count(*) FILTER (
               WHERE d.status IN (${OPEN_LIST}) AND d.delivered_by IS NULL
             ) AS unassigned_count,
             coalesce(sum(
               CASE WHEN d.payment_status = 'COD'
                     AND d.status <> 'CANCELLED'
                    THEN greatest(0, least(
                           coalesce(acc.current_balance, 0),
                           coalesce(s.total - s.paid_total,
                                    coalesce(acc.current_balance, 0))))
                    ELSE 0 END
             ), 0) AS pending_to_collect
      ${fromClause}
       WHERE ${where}
      `,
      params,
    );

    return {
      ...paginate(page, take, rows.map(this.toRow), Number(totals.total)),
      openCount: Number(totals.open_count),
      overdueCount: Number(totals.overdue_count),
      unassignedCount: Number(totals.unassigned_count),
      pendingToCollect: Number(totals.pending_to_collect),
    };
  }

  // ─── La ficha ─────────────────────────────────────────────────────────────

  async findOne(scope: TenantScope, uuid: string): Promise<DeliveryDetail> {
    const [row]: Row[] = await this.dataSource.query(
      `
      SELECT ${this.rowColumns()}, d.type::text AS raw_type,
             d.status::text AS raw_status, d.customer_id
      ${this.baseFrom()}
       WHERE d.uuid = $1 AND d.store_id = ANY($2::bigint[])
      `,
      [uuid, scope.effectiveStoreIds],
    );

    if (!row) throw new NotFoundException(`Entrega ${uuid} no encontrada`);

    const lines: Row[] = await this.dataSource.query(
      `
      SELECT v.uuid::text AS variant_uuid, p.name AS product_name,
             v.name AS variant_name, v.sku, u.abbreviation AS unit,
             di.quantity,
             si.quantity AS sold_quantity
        FROM delivery_items di
        JOIN deliveries d       ON d.id = di.delivery_id
        JOIN product_variants v ON v.id = di.product_variant_id
        JOIN products p         ON p.id = v.product_id
        LEFT JOIN units u       ON u.id = v.unit_id
        LEFT JOIN sale_items si ON si.id = di.sale_item_id
       WHERE d.uuid = $1 AND d.store_id = ANY($2::bigint[])
       ORDER BY p.name, v.name NULLS FIRST
      `,
      [uuid, scope.effectiveStoreIds],
    );

    const events: Row[] = await this.dataSource.query(
      `
      SELECT h.created_at,
             h.old_status::text AS old_status,
             h.new_status::text AS new_status,
             h.reason,
             NULLIF(btrim(concat_ws(' ', usr.firstname, usr.lastname)), '')
               AS user_name,
             -- Cuánto duró el paso anterior. Es lo que dice dónde se atasca el
             -- reparto: si siempre son las cuatro horas entre "lista" y "en
             -- ruta", el problema no es el repartidor.
             EXTRACT(EPOCH FROM (
               h.created_at - lag(h.created_at) OVER (
                 PARTITION BY h.delivery_id ORDER BY h.created_at, h.id)
             )) / 60 AS minutes_previous
        FROM delivery_status_history h
        JOIN deliveries d   ON d.id = h.delivery_id
        LEFT JOIN users usr ON usr.id = h.changed_by
       WHERE d.uuid = $1 AND d.store_id = ANY($2::bigint[])
       ORDER BY h.created_at, h.id
      `,
      [uuid, scope.effectiveStoreIds],
    );

    const [others]: Array<{ count: string }> = await this.dataSource.query(
      `SELECT count(*) FROM deliveries d
        WHERE d.store_id = ANY($2::bigint[])
          AND d.customer_id IS NOT NULL
          AND d.customer_id = $3::bigint
          AND d.uuid <> $1
          AND d.status IN (${OPEN_LIST})`,
      [uuid, scope.effectiveStoreIds, row.customer_id],
    );

    return {
      delivery: this.toRow(row),
      lines: lines.map((line): DeliveryLineRow => ({
        variantUuid: line.variant_uuid as string,
        productName: line.product_name as string,
        variantName: line.variant_name,
        sku: line.sku,
        unit: line.unit,
        quantity: num(line.quantity),
        soldQuantity: maybeNum(line.sold_quantity),
      })),
      timeline: events.map((event): DeliveryEventRow => ({
        createdAt: new Date(event.created_at as string),
        fromStatus: event.old_status,
        toStatus: event.new_status as string,
        reason: event.reason,
        userName: event.user_name,
        minutesInPrevious:
          event.minutes_previous === null
            ? null
            : Math.round(Number(event.minutes_previous)),
      })),
      // Los pasos posibles los decide el servidor y viajan a la pantalla: con
      // la regla duplicada en el navegador, un día ofrece un botón que el
      // servidor rechaza.
      nextStatuses: nextStatuses(
        row.raw_status as DeliveryStatus,
        row.raw_type as DeliveryType,
      ),
      otherOpenForCustomer: Number(others.count),
    };
  }

  // ─── El resumen ───────────────────────────────────────────────────────────

  /**
   * Las cifras del reparto y cómo va cada repartidor.
   *
   * Va aparte de la lista porque contesta otra pregunta: la lista es "qué
   * despacho", esto es "cómo vamos". Con los mismos filtros de sucursal y
   * fecha para que las dos pantallas hablen del mismo día.
   */
  async findSummary(
    scope: TenantScope,
    args: FetchDeliverySummaryArgs,
  ): Promise<DeliverySummary> {
    const params = [
      scope.effectiveStoreIds,
      args.branchUuid ?? null,
      args.courierUuid ?? null,
      args.from ?? null,
      args.to ?? null,
    ];

    const scoped = `
        d.store_id = ANY($1::bigint[])
    AND ($2::uuid IS NULL OR b.uuid = $2::uuid)
    AND ($3::uuid IS NULL OR usr.uuid = $3::uuid)`;

    // El rango acota lo cerrado —lo entregado, lo fallido— pero **no** lo
    // abierto: una entrega prometida para el martes sigue siendo trabajo hoy,
    // y esconderla porque cae fuera del rango la borra de la única pantalla
    // donde alguien la vería.
    const ranged = `
        ($4::date IS NULL OR coalesce(d.delivered_at, d.scheduled_at,
                                      d.created_at)::date >= $4::date)
    AND ($5::date IS NULL OR coalesce(d.delivered_at, d.scheduled_at,
                                      d.created_at)::date <= $5::date)`;

    const fromClause = `
        FROM deliveries d
        JOIN store_branches b ON b.id = d.store_branch_id
        LEFT JOIN users usr   ON usr.id = d.delivered_by
        LEFT JOIN customer_credit_accounts acc
               ON acc.customer_id = d.customer_id AND acc.store_id = d.store_id
        LEFT JOIN sales s     ON s.id = d.sale_id`;

    const [totals]: Array<Record<string, string | null>> =
      await this.dataSource.query(
        `
      SELECT
        count(*) FILTER (WHERE d.status IN (${OPEN_LIST})) AS open_count,
        count(*) FILTER (
          WHERE d.status IN (${OPEN_LIST})
            AND d.scheduled_at::date = CURRENT_DATE
        ) AS today_count,
        count(*) FILTER (
          WHERE d.status IN (${OPEN_LIST})
            AND d.scheduled_at IS NOT NULL
            AND d.scheduled_at < CURRENT_TIMESTAMP
        ) AS overdue_count,
        count(*) FILTER (
          WHERE d.status IN (${OPEN_LIST}) AND d.delivered_by IS NULL
        ) AS unassigned_count,
        count(*) FILTER (
          WHERE d.status IN (${OPEN_LIST}) AND d.scheduled_at IS NULL
        ) AS unscheduled_count,
        count(*) FILTER (
          WHERE d.status = 'DELIVERED' AND d.delivered_at::date = CURRENT_DATE
        ) AS delivered_today,
        count(*) FILTER (
          WHERE d.status = 'FAILED' AND d.failed_at::date = CURRENT_DATE
        ) AS failed_today,
        coalesce(sum(
          CASE WHEN d.payment_status = 'COD' AND d.status <> 'CANCELLED'
               THEN greatest(0, least(
                      coalesce(acc.current_balance, 0),
                      coalesce(s.total - s.paid_total,
                               coalesce(acc.current_balance, 0))))
               ELSE 0 END
        ), 0) AS pending_to_collect,
        avg(
          CASE WHEN d.delivered_at IS NOT NULL
               THEN EXTRACT(EPOCH FROM (d.delivered_at - d.created_at)) / 60 END
        ) AS average_minutes,
        -- De cada cien que salieron a la calle, cuántas no llegaron. Solo
        -- cuenta lo que terminó: lo que sigue en ruta todavía no falló.
        (count(*) FILTER (WHERE d.status = 'FAILED')::numeric * 100)
          / NULLIF(count(*) FILTER (
              WHERE d.status IN ('DELIVERED', 'FAILED', 'RETURNED')), 0)
          AS failure_rate,
        (count(*) FILTER (
            WHERE d.status = 'DELIVERED' AND d.scheduled_at IS NOT NULL
              AND d.delivered_at <= d.scheduled_at)::numeric * 100)
          / NULLIF(count(*) FILTER (
              WHERE d.status = 'DELIVERED' AND d.scheduled_at IS NOT NULL), 0)
          AS on_time_rate
      ${fromClause}
       WHERE ${scoped} AND ${ranged}
      `,
        params,
      );

    const byStatus: Array<Record<string, string>> = await this.dataSource.query(
      `
      SELECT d.status::text AS status, count(*) AS count,
             coalesce(sum(
               CASE WHEN d.payment_status = 'COD'
                    THEN greatest(0, least(
                           coalesce(acc.current_balance, 0),
                           coalesce(s.total - s.paid_total,
                                    coalesce(acc.current_balance, 0))))
                    ELSE 0 END
             ), 0) AS amount
      ${fromClause}
       WHERE ${scoped} AND ${ranged}
       GROUP BY d.status
      `,
      params,
    );

    const couriers: Array<Record<string, string | null>> =
      await this.dataSource.query(
        `
      SELECT usr.uuid::text AS uuid,
             coalesce(NULLIF(btrim(concat_ws(' ', usr.firstname, usr.lastname)), ''),
                      'Sin asignar') AS name,
             count(*) FILTER (WHERE d.status IN (${OPEN_LIST})) AS open_count,
             count(*) FILTER (
               WHERE d.status IN (${OPEN_LIST})
                 AND d.scheduled_at IS NOT NULL
                 AND d.scheduled_at < CURRENT_TIMESTAMP
             ) AS overdue_count,
             count(*) FILTER (WHERE d.status = 'DELIVERED') AS delivered_count,
             count(*) FILTER (WHERE d.status = 'FAILED')    AS failed_count,
             -- Se mide desde que salió, no desde que se creó: el rato que la
             -- entrega esperó en el mostrador no es culpa de quien la lleva.
             avg(
               CASE WHEN d.delivered_at IS NOT NULL AND d.shipped_at IS NOT NULL
                    THEN EXTRACT(EPOCH FROM (d.delivered_at - d.shipped_at)) / 60
               END
             ) AS average_minutes,
             coalesce(sum(
               CASE WHEN d.payment_status = 'COD' AND d.status <> 'CANCELLED'
                    THEN greatest(0, least(
                           coalesce(acc.current_balance, 0),
                           coalesce(s.total - s.paid_total,
                                    coalesce(acc.current_balance, 0))))
                    ELSE 0 END
             ), 0) AS pending_to_collect
      ${fromClause}
       WHERE ${scoped} AND ${ranged}
       GROUP BY usr.uuid, usr.firstname, usr.lastname
       ORDER BY open_count DESC, delivered_count DESC
      `,
        params,
      );

    return {
      openCount: Number(totals.open_count),
      todayCount: Number(totals.today_count),
      overdueCount: Number(totals.overdue_count),
      unassignedCount: Number(totals.unassigned_count),
      unscheduledCount: Number(totals.unscheduled_count),
      deliveredToday: Number(totals.delivered_today),
      failedToday: Number(totals.failed_today),
      pendingToCollect: Number(totals.pending_to_collect),
      averageMinutesToDeliver:
        totals.average_minutes === null
          ? null
          : Number(Number(totals.average_minutes).toFixed(1)),
      failureRate:
        totals.failure_rate === null
          ? null
          : Number(Number(totals.failure_rate).toFixed(1)),
      onTimeRate:
        totals.on_time_rate === null
          ? null
          : Number(Number(totals.on_time_rate).toFixed(1)),
      byStatus: byStatus.map((row): DeliveryStatusCount => ({
        status: row.status,
        count: Number(row.count),
        amountToCollect: Number(row.amount),
      })),
      couriers: couriers.map((row): CourierRow => ({
        uuid: row.uuid,
        name: row.name as string,
        openCount: num(row.open_count),
        overdueCount: num(row.overdue_count),
        deliveredCount: num(row.delivered_count),
        failedCount: num(row.failed_count),
        averageMinutes:
          row.average_minutes === null
            ? null
            : Number(Number(row.average_minutes).toFixed(1)),
        pendingToCollect: num(row.pending_to_collect),
      })),
    };
  }

  /** Quiénes pueden llevar entregas: los usuarios activos de la tienda. */
  async findCouriers(
    scope: TenantScope,
  ): Promise<Array<{ uuid: string; name: string; openCount: number }>> {
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT u.uuid::text AS uuid,
             coalesce(NULLIF(btrim(concat_ws(' ', u.firstname, u.lastname)), ''),
                      u.email) AS name,
             (SELECT count(*) FROM deliveries d
               WHERE d.delivered_by = u.id
                 AND d.store_id = ANY($1::bigint[])
                 AND d.status IN (${OPEN_LIST})) AS open_count
        FROM users u
        JOIN users_tenants ut ON ut.user_id = u.id AND ut.status = 'ACTIVE'
       WHERE EXISTS (SELECT 1 FROM stores s
                      WHERE s.user_tenant_id = ut.id
                        AND s.id = ANY($1::bigint[])
                        AND s.deleted_at IS NULL)
          OR EXISTS (SELECT 1 FROM users_tenants_stores uts
                      WHERE uts.user_tenant_id = ut.id
                        AND uts.store_id = ANY($1::bigint[]))
       ORDER BY name
      `,
      [scope.effectiveStoreIds],
    );

    return rows.map((row) => ({
      uuid: row.uuid as string,
      name: row.name as string,
      openCount: num(row.open_count),
    }));
  }

  /** Las ciudades que aparecen en el reparto, para el filtro de ruta. */
  async findCities(scope: TenantScope): Promise<string[]> {
    const rows: Array<{ city: string }> = await this.dataSource.query(
      `SELECT DISTINCT btrim(city) AS city
         FROM deliveries
        WHERE store_id = ANY($1::bigint[])
          AND NULLIF(btrim(city), '') IS NOT NULL
        ORDER BY city`,
      [scope.effectiveStoreIds],
    );
    return rows.map((row) => row.city);
  }

  // ─── Piezas compartidas ───────────────────────────────────────────────────

  private baseFrom(): string {
    return `
        FROM deliveries d
        JOIN store_branches b ON b.id = d.store_branch_id
        LEFT JOIN customers c ON c.id = d.customer_id
        LEFT JOIN sales s     ON s.id = d.sale_id
        LEFT JOIN users usr   ON usr.id = d.delivered_by
        LEFT JOIN users crt   ON crt.id = d.created_by
        LEFT JOIN delivery_addresses da ON da.delivery_id = d.id
        LEFT JOIN customer_credit_accounts acc
               ON acc.customer_id = d.customer_id AND acc.store_id = d.store_id
        LEFT JOIN LATERAL (
          SELECT count(*) AS item_count, coalesce(sum(di.quantity), 0) AS total_qty
            FROM delivery_items di
           WHERE di.delivery_id = d.id
        ) items ON TRUE`;
  }

  private rowColumns(): string {
    return `
             d.uuid::text AS uuid, d.delivery_number,
             d.type::text AS type, d.status::text AS status,
             d.payment_status::text AS payment_status,
             b.name AS branch_name,
             c.uuid::text AS customer_uuid,
             coalesce(NULLIF(btrim(concat_ws(' ', c.firstname, c.lastname)), ''),
                      c.business_name) AS customer_name,
             coalesce(da.recipient_name, d.recipient_name)   AS recipient_name,
             coalesce(da.recipient_phone, d.recipient_phone) AS recipient_phone,
             coalesce(da.address, d.address) AS address,
             coalesce(da.city, d.city)       AS city,
             da.reference,
             coalesce(da.latitude, d.latitude)   AS latitude,
             coalesce(da.longitude, d.longitude) AS longitude,
             s.uuid::text AS sale_uuid, s.sale_number, s.total AS sale_total,
             greatest(0, least(
               coalesce(acc.current_balance, 0),
               coalesce(s.total - s.paid_total, coalesce(acc.current_balance, 0))
             )) AS amount_to_collect,
             usr.uuid::text AS courier_uuid,
             NULLIF(btrim(concat_ws(' ', usr.firstname, usr.lastname)), '')
               AS courier_name,
             NULLIF(btrim(concat_ws(' ', crt.firstname, crt.lastname)), '')
               AS created_by_name,
             items.item_count, items.total_qty,
             d.scheduled_at, d.prepared_at, d.shipped_at, d.delivered_at,
             d.failed_at, d.cancelled_at, d.created_at,
             -- El atraso lo calcula el servidor. Con el reloj del cliente mal
             -- puesto, una entrega atrasada se vería a tiempo, y ese es el
             -- error que nadie detecta.
             CASE WHEN d.scheduled_at IS NOT NULL
                       AND d.status IN (${OPEN_LIST})
                  THEN EXTRACT(EPOCH FROM
                         (CURRENT_TIMESTAMP - d.scheduled_at)) / 60 END
               AS minutes_late,
             CASE WHEN d.delivered_at IS NOT NULL
                  THEN EXTRACT(EPOCH FROM
                         (d.delivered_at - d.created_at)) / 60 END
               AS minutes_to_deliver,
             (d.status IN (${OPEN_LIST})) AS is_open`;
  }

  private toRow = (row: Row): DeliveryRow => ({
    uuid: row.uuid as string,
    deliveryNumber: row.delivery_number as string,
    type: row.type as string,
    status: row.status as string,
    paymentStatus: row.payment_status as string,
    branchName: row.branch_name,
    customerUuid: row.customer_uuid,
    customerName: row.customer_name,
    recipientName: row.recipient_name,
    recipientPhone: row.recipient_phone,
    address: row.address,
    city: row.city,
    reference: row.reference,
    latitude: maybeNum(row.latitude),
    longitude: maybeNum(row.longitude),
    saleUuid: row.sale_uuid,
    saleNumber: row.sale_number,
    saleTotal: maybeNum(row.sale_total),
    amountToCollect: num(row.amount_to_collect),
    courierUuid: row.courier_uuid,
    courierName: row.courier_name,
    createdByName: row.created_by_name,
    itemCount: num(row.item_count),
    totalQuantity: num(row.total_qty),
    scheduledAt: date(row.scheduled_at),
    preparedAt: date(row.prepared_at),
    shippedAt: date(row.shipped_at),
    deliveredAt: date(row.delivered_at),
    failedAt: date(row.failed_at),
    cancelledAt: date(row.cancelled_at),
    createdAt: new Date(row.created_at as string),
    minutesLate:
      row.minutes_late === null ? null : Math.round(Number(row.minutes_late)),
    minutesToDeliver:
      row.minutes_to_deliver === null
        ? null
        : Math.round(Number(row.minutes_to_deliver)),
    isOpen: Boolean(row.is_open),
  });

  /**
   * Arma el `where` con todos los filtros.
   *
   * Cada filtro es una condición que se anula sola cuando su parámetro va
   * nulo. Es más SQL que construir la cadena a trozos, pero el plan de la
   * consulta se reutiliza entre llamadas y —lo que importa más— no hay ninguna
   * rama donde un filtro se cuele sin comprobar el alcance de la tienda.
   */
  private buildQuery(
    scope: TenantScope,
    args: FetchDeliveriesViewArgs,
  ): { fromClause: string; where: string; params: unknown[] } {
    const dateColumn =
      args.dateField === DeliveryDateField.DELIVERED
        ? 'd.delivered_at'
        : args.dateField === DeliveryDateField.CREATED
          ? 'd.created_at'
          : 'd.scheduled_at';

    const where = `
        d.store_id = ANY($1::bigint[])
    AND ($2::text IS NULL
         OR d.delivery_number ILIKE '%' || $2 || '%'
         OR s.sale_number     ILIKE '%' || $2 || '%'
         OR d.recipient_name  ILIKE '%' || $2 || '%'
         OR d.recipient_phone ILIKE '%' || $2 || '%'
         OR d.address         ILIKE '%' || $2 || '%'
         -- Las notas entran en la búsqueda porque es donde se escribe la seña
         -- del sitio —"la casa del portón verde"—, y eso es lo que alguien
         -- recuerda cuando llama a preguntar por su pedido.
         OR d.delivery_notes  ILIKE '%' || $2 || '%'
         OR c.firstname       ILIKE '%' || $2 || '%'
         OR c.lastname        ILIKE '%' || $2 || '%'
         OR c.business_name   ILIKE '%' || $2 || '%')
    AND ($3::text[] IS NULL OR d.status::text = ANY($3::text[]))
    AND ($4::text IS NULL OR d.type::text = $4)
    AND ($5::text IS NULL OR d.payment_status::text = $5)
    AND ($6::uuid IS NULL OR b.uuid = $6::uuid)
    AND ($7::uuid IS NULL OR c.uuid = $7::uuid)
    AND ($8::uuid IS NULL OR usr.uuid = $8::uuid)
    AND ($9::date IS NULL OR ${dateColumn}::date >= $9::date)
    AND ($10::date IS NULL OR ${dateColumn}::date <= $10::date)
    AND ($11::boolean IS NOT TRUE OR d.status IN (${OPEN_LIST}))
    AND ($12::boolean IS NOT TRUE OR d.scheduled_at::date = CURRENT_DATE)
    AND ($13::boolean IS NOT TRUE
         OR (d.status IN (${OPEN_LIST})
             AND d.scheduled_at IS NOT NULL
             AND d.scheduled_at < CURRENT_TIMESTAMP))
    AND ($14::boolean IS NOT TRUE OR d.delivered_by IS NULL)
    AND ($15::boolean IS NOT TRUE OR d.scheduled_at IS NULL)
    AND ($16::boolean IS NOT TRUE
         OR (d.payment_status = 'COD' AND d.status <> 'CANCELLED'))
    AND ($17::text IS NULL OR coalesce(da.city, d.city) ILIKE '%' || $17 || '%')
    AND ($18::boolean IS NOT TRUE
         OR (coalesce(da.latitude, d.latitude) IS NOT NULL
             AND coalesce(da.longitude, d.longitude) IS NOT NULL))`;

    const params: unknown[] = [
      scope.effectiveStoreIds,
      args.search?.trim() || null,
      args.statuses && args.statuses.length > 0
        ? args.statuses.map((status) => status.toUpperCase())
        : null,
      args.type ?? null,
      args.paymentStatus ?? null,
      args.branchUuid ?? null,
      args.customerUuid ?? null,
      args.courierUuid ?? null,
      args.from ?? null,
      args.to ?? null,
      args.openOnly ?? null,
      args.todayOnly ?? null,
      args.overdueOnly ?? null,
      args.unassignedOnly ?? null,
      args.unscheduledOnly ?? null,
      args.pendingPaymentOnly ?? null,
      args.city?.trim() || null,
      args.withCoordinatesOnly ?? null,
    ];

    return { fromClause: this.baseFrom(), where, params };
  }

  /**
   * Cómo se ordena.
   *
   * El orden por omisión pone lo prometido primero y **lo sin fecha al final**:
   * una entrega sin fecha no es urgente, es que nadie le puso fecha, y
   * mezclarla con lo de hoy esconde lo de hoy.
   */
  private orderBy(order: DeliveryOrder | undefined): string {
    switch (order) {
      case DeliveryOrder.NEWEST:
        return 'd.created_at DESC, d.id DESC';
      case DeliveryOrder.CUSTOMER:
        return 'customer_name NULLS LAST, d.scheduled_at NULLS LAST';
      case DeliveryOrder.ROUTE:
        return 'city NULLS LAST, address NULLS LAST, d.scheduled_at NULLS LAST';
      default:
        return 'd.scheduled_at ASC NULLS LAST, d.created_at DESC';
    }
  }
}
