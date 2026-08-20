import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { CreditPaymentsService } from '../../customers/services/credit-payments.service';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import {
  DeliveryPaymentStatus,
  DeliveryStatus,
  DeliveryType,
  DocumentType,
} from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import {
  AdvanceDeliveryInput,
  AssignCourierInput,
  CollectDeliveryInput,
  CreateDeliveryInput,
  DeliveryAddressInput,
  RescheduleDeliveryInput,
  UpdateDeliveryInput,
} from '../dto/delivery.input';
import {
  assertTransition,
  CLOSED_STATUSES,
  STAMP,
  statusLabel,
} from './delivery-flow';

/** Una entrega ya cargada, con lo justo para decidir sobre ella. */
interface LoadedDelivery {
  id: number;
  uuid: string;
  branchId: number;
  number: string;
  type: DeliveryType;
  status: DeliveryStatus;
  paymentStatus: DeliveryPaymentStatus;
  saleId: number | null;
  customerId: number | null;
  courierId: number | null;
}

/** Una línea ya resuelta, lista para escribirse. */
interface ResolvedLine {
  variantId: number;
  saleItemId: number | null;
  quantity: number;
}

/**
 * La escritura de entregas.
 *
 * Separado de `DeliveriesService`, que solo lee. Aquí vive el recorrido: crear
 * el despacho, asignarle quién lo lleva, moverlo de estado y cobrarlo.
 *
 * Tres decisiones sostienen el módulo entero:
 *
 * - **La entrega no mueve inventario.** La mercadería salió del almacén cuando
 *   se vendió; volver a descontarla al despacharla dejaría la existencia en
 *   negativo una vez por reparto. La entrega es un documento de logística, no
 *   de almacén.
 * - **Cada cambio deja su fila en el historial.** Sin ella no se puede
 *   contestar "¿a qué hora salió?" ni "¿quién la canceló?", que son las dos
 *   preguntas que aparecen en cuanto un cliente reclama.
 * - **El dinero del contra entrega entra por el camino del fiado.** Cobrar aquí
 *   con una vía propia daría dos verdades sobre el mismo billete: una en la
 *   entrega y otra en la cuenta del cliente.
 */
@Injectable()
export class DeliveriesWriteService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly sequences: DocumentSequencesService,
    private readonly credit: CreditPaymentsService,
  ) {}

  // ─── Alta ─────────────────────────────────────────────────────────────────

  /**
   * Crea el despacho.
   *
   * Con venta, las líneas salen de la venta salvo que se recorten: es lo que
   * permite mandar la mitad hoy y la mitad mañana. Sin venta, se escriben a
   * mano; el cliente llamó, la mercadería sale y se factura después.
   */
  async create(
    scope: TenantScope,
    userId: number,
    input: CreateDeliveryInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const type = input.type ?? DeliveryType.LOCAL_DELIVERY;

    if (type !== DeliveryType.PICKUP && !input.address) {
      throw new BadRequestException(
        'Una entrega a domicilio necesita una dirección: sin ella nadie sabe a dónde va.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const branchId = await this.branchId(manager, storeId, input.branchUuid);
      const sale = input.saleUuid
        ? await this.sale(manager, storeId, input.saleUuid)
        : null;
      const customerId = input.customerUuid
        ? await this.customerId(manager, storeId, input.customerUuid)
        : (sale?.customerId ?? null);
      const courierId = input.courierUuid
        ? await this.courierId(manager, scope, input.courierUuid)
        : null;

      const lines = sale
        ? await this.linesFromSale(manager, sale.id, input.lines)
        : await this.linesFromInput(manager, storeId, input.lines);

      if (lines.length === 0) {
        throw new BadRequestException(
          'La entrega necesita al menos un artículo: un despacho vacío no se puede preparar ni recibir.',
        );
      }

      const number = await this.sequences.next(
        manager,
        storeId,
        branchId,
        DocumentType.DELIVERY,
        'ENT-',
      );

      const address = input.address;
      const [row] = await manager.query<Array<{ id: string; uuid: string }>>(
        `INSERT INTO deliveries
           (uuid, store_id, store_branch_id, sale_id, customer_id,
            delivery_number, type, status, payment_status,
            recipient_name, recipient_phone, address, city, state,
            latitude, longitude, delivery_notes, scheduled_at,
            created_by, delivered_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7::delivery_type,
                 $8::delivery_status, $9::delivery_payment_status,
                 $10, $11, $12, $13, $14, $15::numeric, $16::numeric,
                 $17, $18::timestamptz, $19, $20)
         RETURNING id, uuid::text AS uuid`,
        [
          uuidv4(),
          storeId,
          branchId,
          sale?.id ?? null,
          customerId,
          number,
          type,
          DeliveryStatus.PENDING,
          input.paymentStatus ?? DeliveryPaymentStatus.UNPAID,
          address?.recipientName?.trim() ?? null,
          address?.recipientPhone?.trim() ?? null,
          address?.address?.trim() ?? null,
          address?.city?.trim() ?? null,
          address?.state?.trim() ?? null,
          address?.latitude ?? null,
          address?.longitude ?? null,
          input.notes?.trim() || null,
          input.scheduledAt ?? null,
          userId,
          courierId,
        ],
      );

      const deliveryId = Number(row.id);

      // La dirección se guarda dos veces a propósito: plana en `deliveries`
      // para que la pizarra la lea sin un join más, y estructurada en
      // `delivery_addresses` con la referencia y las coordenadas, que es lo que
      // mira quien va conduciendo.
      if (address) await this.writeAddress(manager, deliveryId, address);

      for (const line of lines) {
        await manager.query(
          `INSERT INTO delivery_items
             (delivery_id, sale_item_id, product_variant_id, quantity)
           VALUES ($1, $2, $3, $4::numeric)`,
          [deliveryId, line.saleItemId, line.variantId, line.quantity],
        );
      }

      await this.writeHistory(
        manager,
        deliveryId,
        null,
        DeliveryStatus.PENDING,
        sale ? `Desde la venta ${sale.number}` : null,
        userId,
      );

      return {
        status: 'ok',
        uuid: row.uuid,
        message: `Entrega ${number} creada.`,
      };
    });
  }

  // ─── Edición ──────────────────────────────────────────────────────────────

  /**
   * Corrige la entrega.
   *
   * Se puede tocar hasta que se cierra, **incluso en ruta**: una llamada que
   * redirige al repartidor a otra dirección es lo normal, y bloquearlo dejaría
   * el dato viejo en el sistema y el nuevo en un mensaje de WhatsApp.
   */
  async update(
    scope: TenantScope,
    input: UpdateDeliveryInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const delivery = await this.owned(manager, storeId, input.uuid);
      this.assertEditable(delivery);

      const address = input.address;
      await manager.query(
        `UPDATE deliveries SET
           type            = coalesce($2::delivery_type, type),
           payment_status  = coalesce($3::delivery_payment_status, payment_status),
           scheduled_at    = CASE WHEN $4::text IS NULL THEN scheduled_at
                                  ELSE $4::timestamptz END,
           delivery_notes  = CASE WHEN $5::text IS NULL THEN delivery_notes
                                  ELSE NULLIF(btrim($5), '') END,
           recipient_name  = coalesce($6, recipient_name),
           recipient_phone = coalesce($7, recipient_phone),
           address         = coalesce($8, address),
           city            = coalesce($9, city),
           state           = coalesce($10, state),
           latitude        = coalesce($11::numeric, latitude),
           longitude       = coalesce($12::numeric, longitude),
           updated_at      = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [
          delivery.id,
          input.type ?? null,
          input.paymentStatus ?? null,
          input.scheduledAt ?? null,
          input.notes ?? null,
          address?.recipientName?.trim() ?? null,
          address?.recipientPhone?.trim() ?? null,
          address?.address?.trim() ?? null,
          address?.city?.trim() ?? null,
          address?.state?.trim() ?? null,
          address?.latitude ?? null,
          address?.longitude ?? null,
        ],
      );

      if (address) await this.writeAddress(manager, delivery.id, address);

      return {
        status: 'ok',
        uuid: delivery.uuid,
        message: `Entrega ${delivery.number} guardada.`,
      };
    });
  }

  /** Cambia la fecha prometida y lo deja anotado. */
  async reschedule(
    scope: TenantScope,
    userId: number,
    input: RescheduleDeliveryInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const delivery = await this.owned(manager, storeId, input.uuid);
      this.assertEditable(delivery);

      await manager.query(
        `UPDATE deliveries
            SET scheduled_at = $2::timestamptz, updated_at = CURRENT_TIMESTAMP
          WHERE id = $1`,
        [delivery.id, input.scheduledAt],
      );

      // Reprogramar no cambia el estado, pero sí deja fila: la pregunta que
      // llega después es "¿por qué no llegó el martes?", y la respuesta vive
      // aquí y no en la memoria de nadie.
      await this.writeHistory(
        manager,
        delivery.id,
        delivery.status,
        delivery.status,
        input.reason?.trim()
          ? `Reprogramada: ${input.reason.trim()}`
          : 'Reprogramada',
        userId,
      );

      return {
        status: 'ok',
        uuid: delivery.uuid,
        message: 'Fecha de entrega cambiada.',
      };
    });
  }

  /** Quién la lleva. */
  async assignCourier(
    scope: TenantScope,
    userId: number,
    input: AssignCourierInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const delivery = await this.owned(manager, storeId, input.uuid);
      this.assertEditable(delivery);

      const courierId = input.courierUuid
        ? await this.courierId(manager, scope, input.courierUuid)
        : null;

      await manager.query(
        `UPDATE deliveries SET delivered_by = $2, updated_at = CURRENT_TIMESTAMP
          WHERE id = $1`,
        [delivery.id, courierId],
      );

      const name = courierId ? await this.userName(manager, courierId) : null;

      await this.writeHistory(
        manager,
        delivery.id,
        delivery.status,
        delivery.status,
        name ? `Asignada a ${name}` : 'Sin repartidor asignado',
        userId,
      );

      return {
        status: 'ok',
        uuid: delivery.uuid,
        message: name ? `${name} la lleva.` : 'Quedó sin asignar.',
      };
    });
  }

  // ─── El recorrido ─────────────────────────────────────────────────────────

  /**
   * Mueve la entrega al estado pedido.
   *
   * **Salir a la calle exige repartidor.** Es la única puerta con llave del
   * recorrido, y está ahí porque una entrega en ruta sin nombre es mercadería
   * que nadie sabe quién tiene.
   */
  async advance(
    scope: TenantScope,
    userId: number,
    input: AdvanceDeliveryInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const target = this.parseStatus(input.status);

    return this.dataSource.transaction(async (manager) => {
      const delivery = await this.owned(manager, storeId, input.uuid);

      assertTransition(delivery.status, target, delivery.type, input.reason);

      if (target === DeliveryStatus.IN_TRANSIT && !delivery.courierId) {
        throw new BadRequestException(
          'Antes de que salga hay que decir quién la lleva: una entrega en la calle sin nombre es mercadería perdida.',
        );
      }

      const stamp = STAMP[target];
      await manager.query(
        `UPDATE deliveries
            SET status = $2::delivery_status,
                ${stamp ? `${stamp} = CURRENT_TIMESTAMP,` : ''}
                updated_at = CURRENT_TIMESTAMP
          WHERE id = $1`,
        [delivery.id, target],
      );

      await this.writeHistory(
        manager,
        delivery.id,
        delivery.status,
        target,
        input.reason?.trim() || null,
        userId,
      );

      const owesOnDelivery =
        target === DeliveryStatus.DELIVERED &&
        delivery.paymentStatus === DeliveryPaymentStatus.COD;

      return {
        status: 'ok',
        uuid: delivery.uuid,
        message: owesOnDelivery
          ? `Entrega ${delivery.number} entregada. Falta registrar el cobro contra entrega.`
          : `Entrega ${delivery.number} ${statusLabel(target)}.`,
      };
    });
  }

  // ─── El cobro ─────────────────────────────────────────────────────────────

  /**
   * El repartidor volvió con la plata.
   *
   * Marca la entrega como cobrada y, si la venta había quedado a deber en la
   * cuenta del cliente, **registra el abono por el camino de siempre**: baja el
   * saldo y mete el efectivo en la caja abierta. Reutilizarlo no es pereza — es
   * que ese camino ya sabe abrir la cuenta, bloquear el saldo, escribir el
   * movimiento de caja y rechazar los cobros de más.
   *
   * Cuando no hay nada que abonar —la venta se pagó en el mostrador, o no hay
   * cliente— solo se marca, y el mensaje lo dice para que nadie salga a buscar
   * un movimiento de caja que no existe.
   */
  async collect(
    scope: TenantScope,
    userId: number,
    input: CollectDeliveryInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    const delivery = await this.dataSource.transaction((manager) =>
      this.owned(manager, storeId, input.uuid),
    );

    if (delivery.paymentStatus === DeliveryPaymentStatus.PAID) {
      throw new BadRequestException('Esa entrega ya estaba cobrada.');
    }

    const owed = await this.customerOwes(delivery.id);
    const asked = input.amount ?? owed.pending;
    const amount = Math.min(asked, owed.pending);
    const settles = owed.customerUuid !== null && amount > 0;

    // El abono va en la transacción de `CreditPaymentsService`: es quien
    // bloquea la cuenta y escribe la caja, y partirlo dejaría el saldo movido
    // y el efectivo sin registrar.
    if (settles) {
      await this.credit.registerPayment(scope, userId, {
        storeUuid: input.storeUuid,
        customerUuid: owed.customerUuid as string,
        branchUuid: owed.branchUuid,
        amount,
        ...(input.paymentMethodUuid && {
          paymentMethodUuid: input.paymentMethodUuid,
        }),
        reference: input.reference?.trim() || delivery.number,
        notes: `Contra entrega ${delivery.number}`,
      });
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `UPDATE deliveries
            SET payment_status = $2::delivery_payment_status,
                updated_at = CURRENT_TIMESTAMP
          WHERE id = $1`,
        [delivery.id, DeliveryPaymentStatus.PAID],
      );
      await this.writeHistory(
        manager,
        delivery.id,
        delivery.status,
        delivery.status,
        settles ? `Cobrada: C$ ${amount.toFixed(2)}` : 'Marcada como cobrada',
        userId,
      );
    });

    return {
      status: 'ok',
      uuid: delivery.uuid,
      message: settles
        ? `Cobrado. El abono bajó el saldo de ${owed.customerName ?? 'el cliente'} y entró a la caja.`
        : 'Entrega marcada como cobrada. No había saldo pendiente del cliente, así que no se movió la caja.',
    };
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  private parseStatus(value: string): DeliveryStatus {
    const status = value.trim().toUpperCase() as DeliveryStatus;
    if (!Object.values(DeliveryStatus).includes(status)) {
      throw new BadRequestException(`"${value}" no es un estado de entrega.`);
    }
    return status;
  }

  private assertEditable(delivery: LoadedDelivery): void {
    if (CLOSED_STATUSES.includes(delivery.status)) {
      throw new BadRequestException(
        `La entrega ${delivery.number} está ${statusLabel(delivery.status)} y ya no se puede cambiar.`,
      );
    }
  }

  private async owned(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<LoadedDelivery> {
    const [row] = await manager.query<Array<Record<string, string | null>>>(
      `SELECT id, uuid::text AS uuid, store_branch_id, delivery_number,
              type::text AS type, status::text AS status,
              payment_status::text AS payment_status,
              sale_id, customer_id, delivered_by
         FROM deliveries
        WHERE uuid = $1 AND store_id = $2`,
      [uuid, storeId],
    );
    if (!row) throw new NotFoundException(`Entrega ${uuid} no encontrada`);

    return {
      id: Number(row.id),
      uuid: row.uuid as string,
      branchId: Number(row.store_branch_id),
      number: row.delivery_number as string,
      type: row.type as DeliveryType,
      status: row.status as DeliveryStatus,
      paymentStatus: row.payment_status as DeliveryPaymentStatus,
      saleId: row.sale_id === null ? null : Number(row.sale_id),
      customerId: row.customer_id === null ? null : Number(row.customer_id),
      courierId: row.delivered_by === null ? null : Number(row.delivered_by),
    };
  }

  /**
   * Cuánto se cobra en la puerta y de quién es esa deuda.
   *
   * Se acota al mínimo entre el saldo del cliente y lo que **esta** venta dejó
   * a deber: cobrar el saldo entero en la puerta sería cobrarle de paso lo de
   * las compras de la semana pasada, que no es lo que el repartidor fue a
   * hacer.
   */
  private async customerOwes(deliveryId: number): Promise<{
    customerUuid: string | null;
    customerName: string | null;
    branchUuid: string;
    pending: number;
  }> {
    const [row] = await this.dataSource.query<
      Array<Record<string, string | null>>
    >(
      `SELECT b.uuid::text AS branch_uuid,
              c.uuid::text AS customer_uuid,
              coalesce(NULLIF(btrim(concat_ws(' ', c.firstname, c.lastname)), ''),
                       c.business_name) AS customer_name,
              least(
                coalesce(acc.current_balance, 0),
                coalesce(s.total - s.paid_total, coalesce(acc.current_balance, 0))
              ) AS pending
         FROM deliveries d
         JOIN store_branches b ON b.id = d.store_branch_id
         LEFT JOIN customers c ON c.id = d.customer_id
         LEFT JOIN customer_credit_accounts acc
                ON acc.customer_id = c.id AND acc.store_id = d.store_id
         LEFT JOIN sales s ON s.id = d.sale_id
        WHERE d.id = $1`,
      [deliveryId],
    );

    return {
      customerUuid: row.customer_uuid,
      customerName: row.customer_name,
      branchUuid: row.branch_uuid as string,
      pending: Math.max(0, Number(row.pending ?? 0)),
    };
  }

  private async writeAddress(
    manager: EntityManager,
    deliveryId: number,
    address: DeliveryAddressInput,
  ): Promise<void> {
    await manager.query(
      `INSERT INTO delivery_addresses
         (uuid, delivery_id, recipient_name, recipient_phone, address,
          city, state, latitude, longitude, reference)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::numeric, $9::numeric, $10)
       ON CONFLICT (delivery_id) DO UPDATE SET
         recipient_name  = EXCLUDED.recipient_name,
         recipient_phone = EXCLUDED.recipient_phone,
         address         = EXCLUDED.address,
         city            = EXCLUDED.city,
         state           = EXCLUDED.state,
         latitude        = EXCLUDED.latitude,
         longitude       = EXCLUDED.longitude,
         reference       = EXCLUDED.reference`,
      [
        uuidv4(),
        deliveryId,
        address.recipientName.trim(),
        address.recipientPhone?.trim() || null,
        address.address.trim(),
        address.city?.trim() || null,
        address.state?.trim() || null,
        address.latitude ?? null,
        address.longitude ?? null,
        address.reference?.trim() || null,
      ],
    );
  }

  private async writeHistory(
    manager: EntityManager,
    deliveryId: number,
    from: DeliveryStatus | null,
    to: DeliveryStatus,
    reason: string | null,
    userId: number,
  ): Promise<void> {
    await manager.query(
      // `delivery_status_history` no lleva `uuid`: es una fila de bitácora que
      // nadie referencia desde fuera, así que no necesita identificador público.
      `INSERT INTO delivery_status_history
         (delivery_id, old_status, new_status, reason, changed_by)
       VALUES ($1, $2::delivery_status, $3::delivery_status, $4, $5)`,
      [deliveryId, from, to, reason, userId],
    );
  }

  private async branchId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const [row] = await manager.query<Array<{ id: string }>>(
      `SELECT id FROM store_branches WHERE uuid = $1 AND store_id = $2`,
      [uuid, storeId],
    );
    if (!row) {
      throw new NotFoundException(`La sucursal ${uuid} no es de esta tienda.`);
    }
    return Number(row.id);
  }

  private async sale(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<{ id: number; number: string; customerId: number | null }> {
    const [row] = await manager.query<
      Array<{ id: string; sale_number: string; customer_id: string | null }>
    >(
      `SELECT id, sale_number, customer_id FROM sales
        WHERE uuid = $1 AND store_id = $2 AND status <> 'CANCELLED'`,
      [uuid, storeId],
    );
    if (!row) {
      throw new NotFoundException(
        `La venta ${uuid} no existe, no es de esta tienda o está anulada.`,
      );
    }
    return {
      id: Number(row.id),
      number: row.sale_number,
      customerId: row.customer_id === null ? null : Number(row.customer_id),
    };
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

  /**
   * El repartidor tiene que ser alguien de esta tienda.
   *
   * Se comprueba por las dos vías por las que un usuario llega a una tienda
   * —ser dueño o tenerla asignada—, las mismas que usa el alcance del tenant.
   * Sin esto, un uuid de usuario de otra cuenta pasaría la clave foránea.
   */
  private async courierId(
    manager: EntityManager,
    scope: TenantScope,
    uuid: string,
  ): Promise<number> {
    const [row] = await manager.query<Array<{ id: string }>>(
      `SELECT u.id
         FROM users u
         JOIN users_tenants ut ON ut.user_id = u.id AND ut.status = 'ACTIVE'
        WHERE u.uuid = $1
          AND (
            EXISTS (SELECT 1 FROM stores s
                     WHERE s.user_tenant_id = ut.id
                       AND s.id = ANY($2::bigint[])
                       AND s.deleted_at IS NULL)
            OR EXISTS (SELECT 1 FROM users_tenants_stores uts
                        WHERE uts.user_tenant_id = ut.id
                          AND uts.store_id = ANY($2::bigint[]))
          )
        LIMIT 1`,
      [uuid, scope.effectiveStoreIds],
    );
    if (!row) {
      throw new NotFoundException(
        `El usuario ${uuid} no trabaja en esta tienda.`,
      );
    }
    return Number(row.id);
  }

  private async userName(
    manager: EntityManager,
    userId: number,
  ): Promise<string | null> {
    const [row] = await manager.query<Array<{ name: string | null }>>(
      `SELECT NULLIF(btrim(concat_ws(' ', firstname, lastname)), '') AS name
         FROM users WHERE id = $1`,
      [userId],
    );
    return row?.name ?? null;
  }

  /**
   * Las líneas que salen de la venta.
   *
   * Sin recorte va lo que quede por despachar. Con recorte se comprueba que lo
   * pedido exista en la venta y que no pase de lo vendido **descontando lo que
   * otras entregas ya se llevaron**: dos despachos parciales que suman más de
   * lo vendido es mercadería que sale dos veces.
   */
  private async linesFromSale(
    manager: EntityManager,
    saleId: number,
    requested:
      | Array<{ variantUuid: string; quantity: number; saleItemUuid?: string }>
      | undefined,
  ): Promise<ResolvedLine[]> {
    const items = await manager.query<
      Array<{
        id: string;
        uuid: string;
        variant_id: string;
        variant_uuid: string;
        quantity: string;
        already: string;
      }>
    >(
      `SELECT i.id, i.uuid::text AS uuid,
              i.product_variant_id AS variant_id,
              v.uuid::text AS variant_uuid,
              i.quantity,
              coalesce((
                SELECT sum(di.quantity)
                  FROM delivery_items di
                  JOIN deliveries d ON d.id = di.delivery_id
                 WHERE di.sale_item_id = i.id
                   AND d.status <> 'CANCELLED'
              ), 0) AS already
         FROM sale_items i
         JOIN product_variants v ON v.id = i.product_variant_id
        WHERE i.sale_id = $1
        ORDER BY i.id`,
      [saleId],
    );

    if (!requested || requested.length === 0) {
      const left = items
        .map((item) => ({
          variantId: Number(item.variant_id),
          saleItemId: Number(item.id),
          quantity: Number(
            (Number(item.quantity) - Number(item.already)).toFixed(3),
          ),
        }))
        .filter((line) => line.quantity > 0);

      if (left.length === 0) {
        throw new BadRequestException(
          'Esa venta ya está despachada por completo. Si hay que volver a mandar algo, armá la entrega a mano.',
        );
      }
      return left;
    }

    return requested.map((line): ResolvedLine => {
      const item = line.saleItemUuid
        ? items.find((i) => i.uuid === line.saleItemUuid)
        : items.find((i) => i.variant_uuid === line.variantUuid);

      if (!item) {
        throw new BadRequestException(
          'Uno de los artículos no está en esa venta. Solo se puede despachar lo que se vendió.',
        );
      }

      const left = Number(item.quantity) - Number(item.already);
      if (line.quantity > left + 0.0001) {
        throw new BadRequestException(
          `De ese artículo quedan ${left} por despachar y se pidieron ${line.quantity}.`,
        );
      }

      return {
        variantId: Number(item.variant_id),
        saleItemId: Number(item.id),
        quantity: line.quantity,
      };
    });
  }

  /** Las líneas escritas a mano, para la entrega sin venta. */
  private async linesFromInput(
    manager: EntityManager,
    storeId: number,
    requested: Array<{ variantUuid: string; quantity: number }> | undefined,
  ): Promise<ResolvedLine[]> {
    if (!requested || requested.length === 0) return [];

    const seen = new Set<string>();
    const lines: ResolvedLine[] = [];

    for (const line of requested) {
      if (seen.has(line.variantUuid)) {
        throw new BadRequestException(
          'Un artículo aparece dos veces. Juntá las cantidades en una sola línea.',
        );
      }
      seen.add(line.variantUuid);

      const [row] = await manager.query<Array<{ id: string }>>(
        `SELECT id FROM product_variants WHERE uuid = $1 AND store_id = $2`,
        [line.variantUuid, storeId],
      );
      if (!row) {
        throw new NotFoundException(
          `El producto ${line.variantUuid} no está en el catálogo de esta tienda.`,
        );
      }
      lines.push({
        variantId: Number(row.id),
        saleItemId: null,
        quantity: line.quantity,
      });
    }

    return lines;
  }

  private singleStoreId(scope: TenantScope): number {
    if (!scope.requestedStoreId) {
      throw new BadRequestException(
        'Hace falta indicar en qué tienda se registra la entrega.',
      );
    }
    return scope.requestedStoreId;
  }
}
