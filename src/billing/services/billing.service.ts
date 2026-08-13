import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  DataSource,
  EntityManager,
  FindOptionsWhere,
  In,
  LessThanOrEqual,
  MoreThanOrEqual,
  Not,
  Repository,
} from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { PlatformCharge } from '../entities/platform-charge.entity';
import { PlatformPayment } from '../entities/platform-payment.entity';
import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';
import { FetchChargesArgs } from '../dto/fetch-charges.args';
import { FetchOverdueArgs } from '../dto/fetch-overdue.args';
import { RegisterPaymentInput } from '../dto/register-payment.input';
import {
  CollectorMethodTotal,
  CollectorSummary,
  OverdueStore,
  OverdueStoresPaginated,
} from '../models/billing';
import {
  ChargeStatus,
  PlatformPaymentMethod,
  SubscriptionStatus,
} from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';

/** Estados de un cargo que todavía representan deuda viva. */
const ESTADOS_CON_SALDO = [
  ChargeStatus.PENDING,
  ChargeStatus.PARTIAL,
  ChargeStatus.OVERDUE,
];

/** Fila cruda de la lista de mora. */
interface OverdueRow {
  store_uuid: string;
  store_name: string;
  plan: string;
  total_due: string;
  days_overdue: number;
  collector_firstname: string | null;
  collector_lastname: string | null;
  oldest_due_date: string | Date;
}

/** Fila cruda del desglose por método de cobro. */
interface MethodRow {
  method: PlatformPaymentMethod;
  payment_count: number;
  total: string;
}

@Injectable()
export class BillingService {
  constructor(
    @InjectRepository(PlatformCharge)
    private readonly chargeRepo: Repository<PlatformCharge>,
    @InjectRepository(Store) private readonly storeRepo: Repository<Store>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  // ─── Registro de cobros ─────────────────────────────────────────────────────

  /**
   * Registra un cobro contra un cargo, recalcula su saldo y, si con esto la
   * tienda queda a cero, **reactiva su suscripción**.
   *
   * Todo va en una sola transacción porque las tres escrituras son la misma
   * operación de negocio: el pago, el acumulado del cargo y el estado de la
   * suscripción. Si se aplicaran por separado y fallara la última, el cobrador
   * habría cobrado y el cliente seguiría bloqueado.
   *
   * Sobre la reactivación automática: suspender es una decisión manual del
   * superadministrador —conoce al cliente y sabe si es un despiste o una
   * fuga—, pero reactivar no puede serlo. Si el cobrador cobra en la calle y
   * la tienda sigue sin poder facturar hasta que alguien en oficina toque un
   * botón, el cliente llama enfadado y con razón: ya pagó.
   *
   * Solo se reactiva si la tienda **no** tiene otros cargos pendientes o
   * vencidos. Saldar el mes de marzo no borra la deuda de febrero.
   */
  async registerPayment(
    input: RegisterPaymentInput,
    collectorUuid: string,
  ): Promise<SuccessResponse> {
    const collector = await this.userRepo.findOne({
      where: { uuid: collectorUuid },
    });
    if (!collector) {
      throw new NotFoundException(`Cobrador ${collectorUuid} no encontrado`);
    }

    return this.dataSource.transaction(async (manager) => {
      const chargeRepo = manager.getRepository(PlatformCharge);

      // Bloqueo de la fila: dos cobros simultáneos contra el mismo cargo
      // leerían el mismo `paid_amount` y uno de los dos se perdería del
      // acumulado, dejando un cargo cobrado dos veces pero saldado a medias.
      const charge = await chargeRepo.findOne({
        where: { uuid: input.chargeUuid },
        lock: { mode: 'pessimistic_write' },
      });
      if (!charge) {
        throw new NotFoundException(`Cargo ${input.chargeUuid} no encontrado`);
      }

      if (charge.status === ChargeStatus.CANCELLED) {
        throw new BadRequestException(
          'El cargo está cancelado: no admite cobros',
        );
      }
      if (charge.status === ChargeStatus.PAID) {
        throw new BadRequestException('El cargo ya está saldado');
      }

      const total = this.round(Number(charge.amount));
      const paidSoFar = this.round(Number(charge.paidAmount));
      const pending = this.round(total - paidSoFar);
      const amount = this.round(input.amount);

      if (amount <= 0) {
        throw new BadRequestException('El monto del pago debe ser mayor que 0');
      }
      if (amount > pending) {
        throw new BadRequestException(
          `El pago de ${amount} excede el saldo pendiente del cargo (${pending})`,
        );
      }

      const payment = manager.getRepository(PlatformPayment).create({
        uuid: uuidv4(),
        chargeId: charge.id,
        amount,
        // La moneda la manda el cargo: un abono no puede cambiarla a mitad.
        currencyCode: charge.currencyCode,
        method: input.method,
        // Sin fecha explícita se asume cobro en el momento; con ella es una
        // captura posterior, de cuando el cobrador no tuvo señal en la calle.
        paidAt: input.paidAt ? new Date(input.paidAt) : new Date(),
        receiptNumber: input.receiptNumber,
        notes: input.notes,
        collectedBy: collector.id,
      });
      await manager.getRepository(PlatformPayment).save(payment);

      const paidAmount = this.round(paidSoFar + amount);
      const status =
        paidAmount >= total
          ? ChargeStatus.PAID
          : paidAmount > 0
            ? ChargeStatus.PARTIAL
            : charge.status;

      await chargeRepo.update(charge.id, { paidAmount, status });

      const reactivated =
        status === ChargeStatus.PAID
          ? await this.reactivateIfSettled(manager, charge)
          : false;

      return {
        status: 'ok',
        uuid: payment.uuid,
        message: reactivated
          ? 'Pago registrado; cargo saldado y suscripción reactivada'
          : status === ChargeStatus.PAID
            ? 'Pago registrado; cargo saldado'
            : `Pago registrado; queda un saldo pendiente de ${this.round(total - paidAmount)}`,
      };
    });
  }

  // ─── Consultas de plataforma ────────────────────────────────────────────────

  /**
   * La lista de mora: tiendas con cargos vencidos, con días de atraso, monto
   * adeudado, plan y cobrador asignado. Es la consulta que dispara la
   * suspensión y el motivo principal de todo el módulo.
   *
   * Va en SQL crudo y no en el query builder por dos razones: la mora se mira
   * **por tienda** y no por cargo, lo que obliga a agregar varias filas de
   * `platform_charges` en una sola; y necesita datos de cinco tablas que no
   * cuelgan todas de la entidad raíz. Expresado con el query builder saldría
   * una cadena de joins y `addSelect` que nadie podría leer para verificar si
   * el `SUM` está bien puesto — y aquí una suma mal puesta es cobrarle de más
   * a un cliente.
   *
   * Se excluyen los cargos cancelados y los ya saldados, y las tiendas
   * borradas. Un cargo `PENDING` cuya fecha aún no llega tampoco es mora: se
   * exige `due_date < CURRENT_DATE`, no basta con el estado, porque `OVERDUE`
   * lo pone un proceso aparte y no puede darse por sentado que ya corrió.
   */
  async findOverdue(args: FetchOverdueArgs): Promise<OverdueStoresPaginated> {
    const { page, take, collectorUuid, minDaysOverdue, search } = args;
    const skip = (page - 1) * take;

    const params: unknown[] = [];
    const conditions: string[] = [
      `c.status IN ('PENDING', 'PARTIAL', 'OVERDUE')`,
      `c.due_date < CURRENT_DATE`,
      `(c.amount - c.paid_amount) > 0`,
      `s.deleted_at IS NULL`,
    ];

    if (collectorUuid) {
      params.push(collectorUuid);
      conditions.push(`col.uuid = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      conditions.push(`s.name ILIKE $${params.length}`);
    }

    let having = '';
    if (minDaysOverdue !== undefined && minDaysOverdue !== null) {
      params.push(minDaysOverdue);
      having = `HAVING (CURRENT_DATE - MIN(c.due_date)) >= $${params.length}`;
    }

    const fromAndWhere = `
        FROM platform_charges c
        JOIN stores s ON s.id = c.store_id
        JOIN store_subscriptions sub ON sub.id = c.subscription_id
        JOIN plans p ON p.id = sub.plan_id
        LEFT JOIN users col ON col.id = sub.collector_id
       WHERE ${conditions.join('\n         AND ')}
       GROUP BY s.uuid, s.name, p.name, col.firstname, col.lastname
       ${having}
    `;

    // El total se cuenta sobre el agrupado, no sobre los cargos: lo que se
    // pagina son tiendas morosas, no facturas vencidas.
    const countRows: { total: string }[] = await this.dataSource.query(
      `SELECT COUNT(*)::bigint AS total FROM (SELECT 1 ${fromAndWhere}) t`,
      params,
    );
    const total = Number(countRows[0]?.total ?? 0);

    params.push(take, skip);
    const rows: OverdueRow[] = await this.dataSource.query(
      `
      SELECT s.uuid                              AS store_uuid,
             s.name                              AS store_name,
             p.name                              AS plan,
             SUM(c.amount - c.paid_amount)       AS total_due,
             MIN(c.due_date)                     AS oldest_due_date,
             (CURRENT_DATE - MIN(c.due_date))::int AS days_overdue,
             col.firstname                       AS collector_firstname,
             col.lastname                        AS collector_lastname
      ${fromAndWhere}
       ORDER BY days_overdue DESC, total_due DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}
      `,
      params,
    );

    const data: OverdueStore[] = rows.map((r) => ({
      storeUuid: r.store_uuid,
      storeName: r.store_name,
      plan: r.plan,
      // Postgres devuelve numeric como string: sin convertir, el monto saldría
      // como texto por la API y cualquier suma lo concatenaría.
      totalDue: this.round(Number(r.total_due)),
      daysOverdue: r.days_overdue,
      collectorName: this.fullName(r.collector_firstname, r.collector_lastname),
      oldestDueDate: this.asDateString(r.oldest_due_date),
    }));

    return this.paginate(data, total, page, take);
  }

  /**
   * Estado de cuenta de una tienda: sus cargos con los pagos de cada uno.
   * Existe para la conversación de "yo ya pagué eso".
   */
  async findChargesByStore(storeUuid: string, args: FetchChargesArgs) {
    const store = await this.storeRepo.findOne({ where: { uuid: storeUuid } });
    if (!store)
      throw new NotFoundException(`Tienda ${storeUuid} no encontrada`);

    const { page, take, status, dateFrom, dateTo } = args;
    const skip = (page - 1) * take;

    const where: FindOptionsWhere<PlatformCharge> = { storeId: store.id };
    if (status) where.status = status;
    if (dateFrom && dateTo) where.dueDate = Between(dateFrom, dateTo);
    else if (dateFrom) where.dueDate = MoreThanOrEqual(dateFrom);
    else if (dateTo) where.dueDate = LessThanOrEqual(dateTo);

    const [data, total] = await this.chargeRepo.findAndCount({
      where,
      relations: { payments: { collector: true } },
      skip,
      take,
      order: { dueDate: 'DESC' },
    });

    return this.paginate(
      data.map((c) => this.toChargeView(c)),
      total,
      page,
      take,
    );
  }

  /**
   * Corte de un cobrador en un período: lo que hay que cuadrar contra lo que
   * entrega. El desglose por método importa porque solo el efectivo se cuenta
   * a mano; transferencias y cheques se concilian contra el banco.
   *
   * El rango se interpreta en la zona horaria del servidor e incluye el día
   * final completo: quien pide el corte "del 1 al 15" espera que lo cobrado
   * la tarde del 15 esté dentro.
   */
  async findCollectorSummary(
    collectorUuid: string,
    dateFrom: string,
    dateTo: string,
  ): Promise<CollectorSummary> {
    const collector = await this.userRepo.findOne({
      where: { uuid: collectorUuid },
    });
    if (!collector) {
      throw new NotFoundException(`Cobrador ${collectorUuid} no encontrado`);
    }
    if (dateTo < dateFrom) {
      throw new BadRequestException(
        'La fecha final no puede ser anterior a la inicial',
      );
    }

    const rows: MethodRow[] = await this.dataSource.query(
      `
      SELECT method,
             COUNT(*)::int          AS payment_count,
             COALESCE(SUM(amount), 0) AS total
        FROM platform_payments
       WHERE collected_by = $1
         AND paid_at >= $2::date
         AND paid_at < ($3::date + INTERVAL '1 day')
       GROUP BY method
       ORDER BY method
      `,
      [collector.id, dateFrom, dateTo],
    );

    const byMethod: CollectorMethodTotal[] = rows.map((r) => ({
      method: r.method,
      total: this.round(Number(r.total)),
      paymentCount: r.payment_count,
    }));

    return {
      collectorUuid,
      collectorName: this.fullName(collector.firstname, collector.lastname),
      dateFrom,
      dateTo,
      totalCollected: this.round(byMethod.reduce((sum, m) => sum + m.total, 0)),
      paymentCount: byMethod.reduce((sum, m) => sum + m.paymentCount, 0),
      byMethod,
    };
  }

  /** Un cargo con su tienda y todos sus pagos, del más reciente al más viejo. */
  async findOne(uuid: string): Promise<PlatformCharge> {
    const charge = await this.chargeRepo.findOne({
      where: { uuid },
      relations: { store: true, payments: { collector: true } },
    });
    if (!charge) throw new NotFoundException(`Cargo ${uuid} no encontrado`);
    return this.toChargeView(charge);
  }

  // ─── Helpers internos ───────────────────────────────────────────────────────

  /**
   * Devuelve la suscripción a `ACTIVE` si la tienda ya no debe nada.
   *
   * La lectura de la suscripción va con `FOR UPDATE` para que dos cobros
   * simultáneos sobre cargos distintos de la misma tienda no compitan por el
   * estado. Y la limpieza de `suspended_*` va en SQL crudo a propósito:
   * poner columnas a NULL con `save()` sobre propiedades opcionales no es
   * fiable —TypeORM trata `undefined` como "no tocar"— y aquí dejar el motivo
   * de suspensión colgando después de reactivar significa que la próxima
   * pantalla de suspensión enseñará un texto que ya no aplica.
   */
  private async reactivateIfSettled(
    manager: EntityManager,
    charge: PlatformCharge,
  ): Promise<boolean> {
    const outstanding = await manager.getRepository(PlatformCharge).count({
      where: {
        storeId: charge.storeId,
        id: Not(charge.id),
        status: In(ESTADOS_CON_SALDO),
      },
    });
    if (outstanding > 0) return false;

    const rows: { status: SubscriptionStatus }[] = await manager.query(
      `SELECT status FROM store_subscriptions WHERE id = $1 FOR UPDATE`,
      [charge.subscriptionId],
    );
    const current = rows[0]?.status;

    // Solo se reactiva lo que la deuda tumbó. Una suscripción CANCELLED se
    // cerró por decisión comercial, no por mora: cobrar un cargo viejo no
    // debe revivirla sola.
    if (
      current !== SubscriptionStatus.SUSPENDED &&
      current !== SubscriptionStatus.OVERDUE
    ) {
      return false;
    }

    await manager.query(
      `
      UPDATE store_subscriptions
         SET status = $1,
             suspended_at = NULL,
             suspended_by = NULL,
             suspension_reason = NULL,
             updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
      `,
      [SubscriptionStatus.ACTIVE, charge.subscriptionId],
    );
    return true;
  }

  /**
   * Postgres devuelve `numeric` como string. Sin esta conversión los montos
   * viajarían como texto por la API y cualquier operación aritmética los
   * concatenaría en vez de sumarlos.
   */
  private toChargeView(charge: PlatformCharge): PlatformCharge {
    const payments = (charge.payments ?? [])
      .map((p) => ({ ...p, amount: Number(p.amount) }))
      .sort((a, b) => +new Date(b.paidAt) - +new Date(a.paidAt));

    return {
      ...charge,
      amount: Number(charge.amount),
      paidAmount: Number(charge.paidAmount),
      payments,
    };
  }

  private paginate<T>(data: T[], total: number, page: number, take: number) {
    const lastPage = Math.ceil(total / take);
    return {
      data,
      total,
      currentPage: page,
      prevPage: page - 1 < 1 ? null : page - 1,
      nextPage: page + 1 > lastPage ? null : page + 1,
      lastPage,
    };
  }

  private fullName(
    firstname?: string | null,
    lastname?: string | null,
  ): string | null {
    const name = `${firstname ?? ''} ${lastname ?? ''}`.trim();
    return name === '' ? null : name;
  }

  /** Las columnas `date` pueden llegar como Date según el driver. */
  private asDateString(value: string | Date): string {
    return value instanceof Date ? value.toISOString().slice(0, 10) : value;
  }

  /** Redondea a dos decimales: la moneda de la tabla es `numeric(15,2)`. */
  private round(value: number): number {
    return Math.round(value * 100) / 100;
  }
}
