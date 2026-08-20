import {
  Inject,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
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
import config from '../../config';
import { AuditWriterService } from '../../audit/services/audit-writer.service';
import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
import { AuditAction } from '../../utils/enums';
import { FetchChargesArgs } from '../dto/fetch-charges.args';
import { FetchOverdueArgs } from '../dto/fetch-overdue.args';
import { FetchPaymentsArgs } from '../dto/fetch-payments.args';
import { FetchPlatformChargesArgs } from '../dto/fetch-platform-charges.args';
import { RegisterPaymentInput } from '../dto/register-payment.input';
import {
  CancelChargeInput,
  GenerateChargesInput,
  ReactivateStoreInput,
  SuspendStoreInput,
} from '../dto/billing-actions.input';
import {
  ChargeGenerationResult,
  OverdueRefreshResult,
  ChargeGenerationRow,
  ChargeListPaginated,
  ChargeListRow,
  CollectionMethodTotal,
  CollectionSummary,
  OverdueStore,
  OverdueStoresPaginated,
  PlatformPaymentsPaginated,
} from '../models/billing';
import {
  ChargeStatus,
  PlatformPaymentMethod,
  SubscriptionStatus,
} from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { affectedRows } from '../../utils/sql/returning';

/** Días entre la emisión del cargo y su vencimiento (docs/plans-and-billing.md). */
const DIAS_PARA_VENCER = 5;

/** Fila cruda del listado global de cargos. */
interface ChargeRow {
  uuid: string;
  amount: string;
  paid_amount: string;
  currency_code: string;
  status: ChargeStatus;
  period_start: Date | string;
  period_end: Date | string;
  due_date: Date | string;
  issued_at: Date | string | null;
  store_uuid: string;
  store_name: string;
  plan_name: string | null;
}

/** Fila cruda del listado de pagos. */
interface PaymentRow {
  uuid: string;
  amount: string;
  currency_code: string;
  method: PlatformPaymentMethod;
  paid_at: Date | string;
  receipt_number: string | null;
  notes: string | null;
  charge_uuid: string;
  period_start: Date | string;
  period_end: Date | string;
  store_uuid: string;
  store_name: string;
}

/** Suscripción candidata a que se le emita el cargo del período. */
interface CandidateRow {
  subscription_id: string;
  subscription_status: SubscriptionStatus;
  store_id: string;
  store_uuid: string;
  store_name: string;
  price: string | null;
  currency_code: string;
}

/** Suscripción bloqueada para escribir su estado. */
interface SubscriptionLockRow {
  id: string;
  status: SubscriptionStatus;
  store_id: string;
  store_name: string;
}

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
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(config.KEY)
    private readonly configService: ConfigType<typeof config>,
    private readonly audit: AuditWriterService,
  ) {}

  // ─── Registro de cobros ─────────────────────────────────────────────────────

  /**
   * Registra un cobro contra un cargo, recalcula su saldo y, si con esto la
   * tienda queda a cero, **reactiva su suscripción**.
   *
   * Todo va en una sola transacción porque las tres escrituras son la misma
   * operación de negocio: el pago, el acumulado del cargo y el estado de la
   * suscripción. Si se aplicaran por separado y fallara la última, se habría
   * cobrado y el cliente seguiría bloqueado.
   *
   * Sobre la reactivación automática: suspender es una decisión manual del
   * superadministrador —conoce al cliente y sabe si es un despiste o una
   * fuga—, pero reactivar no puede serlo. Si se cobra en la calle y la tienda
   * sigue sin poder facturar hasta que alguien en oficina toque un botón, el
   * cliente llama enfadado y con razón: ya pagó.
   *
   * Solo se reactiva si la tienda **no** tiene otros cargos pendientes o
   * vencidos. Saldar el mes de marzo no borra la deuda de febrero.
   */
  async registerPayment(input: RegisterPaymentInput): Promise<SuccessResponse> {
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
        // captura posterior, de cuando no hubo señal en la calle.
        paidAt: input.paidAt ? new Date(input.paidAt) : new Date(),
        receiptNumber: input.receiptNumber,
        notes: input.notes,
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
   * adeudado y plan. Es la consulta que dispara la suspensión y el motivo
   * principal de todo el módulo.
   *
   * Va en SQL crudo y no en el query builder por dos razones: la mora se mira
   * **por tienda** y no por cargo, lo que obliga a agregar varias filas de
   * `platform_charges` en una sola; y necesita datos de varias tablas que no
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
    const { page, take, minDaysOverdue, search } = args;
    const skip = (page - 1) * take;

    const params: unknown[] = [];
    const conditions: string[] = [
      `c.status IN ('PENDING', 'PARTIAL', 'OVERDUE')`,
      `c.due_date < CURRENT_DATE`,
      `(c.amount - c.paid_amount) > 0`,
      `s.deleted_at IS NULL`,
    ];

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
       WHERE ${conditions.join('\n         AND ')}
       GROUP BY s.uuid, s.name, p.name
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
             (CURRENT_DATE - MIN(c.due_date))::int AS days_overdue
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
      relations: { payments: true },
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
   * Corte de recaudación de un período: lo que hay que cuadrar contra lo que
   * hay en mano. El desglose por método importa porque solo el efectivo se
   * cuenta a mano; transferencias y cheques se concilian contra el banco.
   *
   * El rango se interpreta en la zona horaria del servidor e incluye el día
   * final completo: quien pide el corte "del 1 al 15" espera que lo cobrado
   * la tarde del 15 esté dentro.
   */
  async findCollectionSummary(
    dateFrom: string,
    dateTo: string,
  ): Promise<CollectionSummary> {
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
       WHERE paid_at >= $1::date
         AND paid_at < ($2::date + INTERVAL '1 day')
       GROUP BY method
       ORDER BY method
      `,
      [dateFrom, dateTo],
    );

    const byMethod: CollectionMethodTotal[] = rows.map((r) => ({
      method: r.method,
      total: this.round(Number(r.total)),
      paymentCount: r.payment_count,
    }));

    return {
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
      relations: { store: true, payments: true },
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
  // ─── Listados de cobranza ───────────────────────────────────────────────────

  /**
   * Todos los cargos, de todas las tiendas.
   *
   * Es la pantalla de trabajo del mes; `findChargesByStore` responde otra cosa
   * —el estado de cuenta de un cliente— y por eso conviven.
   *
   * Va en SQL y no con el repositorio porque cada fila necesita el nombre de la
   * tienda y su plan: con `relations` serían dos consultas por fila.
   */
  async findAllCharges(
    args: FetchPlatformChargesArgs,
  ): Promise<ChargeListPaginated> {
    const { page, take, search, status, dateFrom, dateTo, onlyOverdue } = args;
    const skip = (page - 1) * take;

    if (dateFrom && dateTo && dateTo < dateFrom) {
      throw new BadRequestException(
        'La fecha final no puede ser anterior a la inicial',
      );
    }

    const params: unknown[] = [];
    const conditions: string[] = ['s.deleted_at IS NULL'];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`s.name ILIKE $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`c.status = $${params.length}`);
    }
    if (dateFrom) {
      params.push(dateFrom);
      conditions.push(`c.period_start >= $${params.length}::date`);
    }
    if (dateTo) {
      params.push(dateTo);
      conditions.push(`c.period_start <= $${params.length}::date`);
    }
    if (onlyOverdue) {
      // Vencido **y con saldo**: un cargo pagado con fecha pasada no es mora.
      conditions.push(`c.due_date < CURRENT_DATE`);
      conditions.push(`c.status IN ('PENDING', 'PARTIAL', 'OVERDUE')`);
      conditions.push(`(c.amount - c.paid_amount) > 0`);
    }

    const joins = `
        FROM platform_charges c
        JOIN stores s ON s.id = c.store_id
        LEFT JOIN store_subscriptions sub ON sub.id = c.subscription_id
        LEFT JOIN plans p ON p.id = sub.plan_id`;
    const where = `WHERE ${conditions.join('\n         AND ')}`;

    const totals: { total: string; pending: string }[] =
      await this.dataSource.query(
        `SELECT COUNT(*)::bigint AS total,
                -- Un cargo anulado no se debe: sumarlo inflaría el saldo del
                -- filtro y la cifra no cuadraría con lo que hay que salir a
                -- cobrar.
                COALESCE(SUM(
                  CASE WHEN c.status = 'CANCELLED' THEN 0
                       ELSE c.amount - c.paid_amount END
                ), 0) AS pending
           ${joins} ${where}`,
        params,
      );
    const total = Number(totals[0]?.total ?? 0);
    const totalPending = this.round(Number(totals[0]?.pending ?? 0));

    params.push(take, skip);
    const rows: ChargeRow[] = await this.dataSource.query(
      `
      SELECT c.uuid, c.amount, c.paid_amount, c.currency_code, c.status,
             c.period_start, c.period_end, c.due_date, c.issued_at,
             s.uuid AS store_uuid, s.name AS store_name,
             p.name AS plan_name
        ${joins}
        ${where}
       ORDER BY c.due_date ASC, s.name ASC
       LIMIT $${params.length - 1} OFFSET $${params.length}
      `,
      params,
    );

    const paginated = this.paginate(
      rows.map((r) => this.toChargeListRow(r)),
      total,
      page,
      take,
    );

    return { ...paginated, totalPending };
  }

  /**
   * Pagos cobrados, con su tienda y el período que saldaron.
   *
   * `totalAmount` suma **todo el filtro**, no la página: quien mira
   * recaudación quiere el total del rango, y sumar lo que ve en pantalla daría
   * el de veinte filas.
   */
  async findPayments(
    args: FetchPaymentsArgs,
  ): Promise<PlatformPaymentsPaginated> {
    const { page, take, search, method, dateFrom, dateTo } = args;
    const skip = (page - 1) * take;

    if (dateFrom && dateTo && dateTo < dateFrom) {
      throw new BadRequestException(
        'La fecha final no puede ser anterior a la inicial',
      );
    }

    const params: unknown[] = [];
    const conditions: string[] = ['s.deleted_at IS NULL'];

    if (search) {
      params.push(`%${search}%`);
      const ph = `$${params.length}`;
      conditions.push(`(s.name ILIKE ${ph} OR pay.receipt_number ILIKE ${ph})`);
    }
    if (method) {
      params.push(method);
      conditions.push(`pay.method = $${params.length}`);
    }
    if (dateFrom) {
      params.push(dateFrom);
      conditions.push(`pay.paid_at >= $${params.length}::date`);
    }
    if (dateTo) {
      params.push(dateTo);
      // Se suma un día para incluir el día final entero: `paid_at` es
      // timestamp y un `<=` dejaría fuera todo lo cobrado después de medianoche.
      conditions.push(
        `pay.paid_at < ($${params.length}::date + INTERVAL '1 day')`,
      );
    }

    const joins = `
        FROM platform_payments pay
        JOIN platform_charges c ON c.id = pay.charge_id
        JOIN stores s ON s.id = c.store_id`;
    const where = `WHERE ${conditions.join('\n         AND ')}`;

    const totals: { total: string; amount: string }[] =
      await this.dataSource.query(
        `SELECT COUNT(*)::bigint AS total, COALESCE(SUM(pay.amount), 0) AS amount ${joins} ${where}`,
        params,
      );
    const total = Number(totals[0]?.total ?? 0);
    const totalAmount = this.round(Number(totals[0]?.amount ?? 0));

    params.push(take, skip);
    const rows: PaymentRow[] = await this.dataSource.query(
      `
      SELECT pay.uuid, pay.amount, pay.currency_code, pay.method, pay.paid_at,
             pay.receipt_number, pay.notes,
             c.uuid AS charge_uuid, c.period_start, c.period_end,
             s.uuid AS store_uuid, s.name AS store_name
        ${joins}
        ${where}
       ORDER BY pay.paid_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}
      `,
      params,
    );

    const paginated = this.paginate(
      rows.map((r) => ({
        uuid: r.uuid,
        storeUuid: r.store_uuid,
        storeName: r.store_name,
        chargeUuid: r.charge_uuid,
        amount: this.round(Number(r.amount)),
        currencyCode: r.currency_code,
        method: r.method,
        paidAt: new Date(r.paid_at).toISOString(),
        receiptNumber: r.receipt_number,
        notes: r.notes,
        periodStart: this.asDateString(r.period_start),
        periodEnd: this.asDateString(r.period_end),
      })),
      total,
      page,
      take,
    );

    return { ...paginated, totalAmount };
  }

  // ─── Generación y acciones ──────────────────────────────────────────────────

  /**
   * Emite los cargos del período que toca.
   *
   * Entran las suscripciones que ya cumplieron su período —o que nunca tuvieron
   * uno— y los **trials vencidos**, que con esta corrida pasan a cobrar: si la
   * prueba terminó y nadie emite el primer cargo, la tienda se queda gratis sin
   * que nadie lo note.
   *
   * Quedan fuera las suspendidas y las canceladas: a quien está bloqueado no se
   * le sigue emitiendo deuda encima.
   *
   * **Es idempotente por diseño de la base**: `uq_platform_charges_periodo` es
   * único sobre `(store_id, period_start, period_end)`, así que correrla dos
   * veces el mismo día no duplica nada. Se comprueba igual antes de insertar
   * para poder informar cuántos se saltaron en vez de reventar la transacción.
   *
   * `dryRun` calcula y devuelve el resumen sin escribir: esto emite deuda a
   * nombre de clientes reales y conviene poder mirarla antes de que exista.
   */
  async generateCharges(
    input: GenerateChargesInput,
    createdByUserId: number,
  ): Promise<ChargeGenerationResult> {
    // Antes de emitir, se ponen al día los vencidos: si no, la corrida del mes
    // deja el panel contando una mora que la lista no muestra.
    if (!input.dryRun) await this.refreshOverdueStatuses();

    const hoy = this.today();

    const params: unknown[] = [hoy, hoy];
    let filtroTienda = '';
    if (input.storeUuid) {
      params.push(input.storeUuid);
      filtroTienda = `AND s.uuid = $${params.length}`;
    }

    // Candidatas: vigentes cuyo período ya cerró (o que no tienen), y trials
    // cuya prueba ya venció.
    const candidatas: CandidateRow[] = await this.dataSource.query(
      `
      SELECT sub.id            AS subscription_id,
             sub.status        AS subscription_status,
             s.id              AS store_id,
             s.uuid            AS store_uuid,
             s.name            AS store_name,
             COALESCE(sub.agreed_price, p.reference_price) AS price,
             COALESCE(sub.currency_code, 'NIO')            AS currency_code
        FROM store_subscriptions sub
        JOIN stores s ON s.id = sub.store_id
        LEFT JOIN plans p ON p.id = sub.plan_id
       WHERE s.deleted_at IS NULL
         AND (
              (sub.status IN ('ACTIVE', 'OVERDUE')
               AND (sub.current_period_end IS NULL
                    OR sub.current_period_end < $1::date))
           OR (sub.status = 'TRIAL'
               AND sub.trial_ends_at IS NOT NULL
               AND sub.trial_ends_at::date <= $2::date)
         )
         ${filtroTienda}
       ORDER BY s.name
      `,
      params,
    );

    const periodo = this.periodFrom(hoy);
    const dueDate = this.addDays(periodo.start, DIAS_PARA_VENCER);

    const previstos: ChargeGenerationRow[] = [];
    let skippedWithoutPrice = 0;
    let trialsPrevistos = 0;

    for (const c of candidatas) {
      const amount = this.round(Number(c.price ?? 0));
      // Sin precio no hay cargo: emitir uno en cero crea una deuda que nadie
      // va a cobrar y ensucia la lista de mora.
      if (amount <= 0) {
        skippedWithoutPrice += 1;
        continue;
      }
      if (c.subscription_status === SubscriptionStatus.TRIAL) {
        trialsPrevistos += 1;
      }
      previstos.push({
        storeUuid: c.store_uuid,
        storeName: c.store_name,
        amount,
        periodStart: periodo.start,
        periodEnd: periodo.end,
        dueDate,
      });
    }

    if (input.dryRun) {
      return {
        dryRun: true,
        generated: previstos.length,
        totalAmount: this.round(
          previstos.reduce((sum, r) => sum + r.amount, 0),
        ),
        skippedWithoutPrice,
        trialsConverted: trialsPrevistos,
        rows: previstos,
      };
    }

    const emitidos: ChargeGenerationRow[] = [];
    let convertidos = 0;

    await this.dataSource.transaction(async (manager) => {
      for (const c of candidatas) {
        const amount = this.round(Number(c.price ?? 0));
        if (amount <= 0) continue;

        const yaExiste = await manager.getRepository(PlatformCharge).count({
          where: {
            storeId: Number(c.store_id),
            periodStart: periodo.start,
            periodEnd: periodo.end,
          },
        });
        if (yaExiste > 0) continue;

        await manager.getRepository(PlatformCharge).save(
          manager.getRepository(PlatformCharge).create({
            uuid: uuidv4(),
            storeId: Number(c.store_id),
            subscriptionId: Number(c.subscription_id),
            periodStart: periodo.start,
            periodEnd: periodo.end,
            amount,
            paidAmount: 0,
            currencyCode: c.currency_code,
            dueDate,
            status: ChargeStatus.PENDING,
            issuedAt: new Date(),
            createdBy: createdByUserId,
          }),
        );

        // El trial que ya venció empieza a cobrar con este cargo.
        const esTrial = c.subscription_status === SubscriptionStatus.TRIAL;
        if (esTrial) convertidos += 1;

        await manager.query(
          `
          UPDATE store_subscriptions
             SET status = $1,
                 current_period_start = $2::date,
                 current_period_end = $3::date,
                 updated_at = CURRENT_TIMESTAMP
           WHERE id = $4
          `,
          [
            esTrial ? SubscriptionStatus.ACTIVE : c.subscription_status,
            periodo.start,
            periodo.end,
            c.subscription_id,
          ],
        );

        emitidos.push({
          storeUuid: c.store_uuid,
          storeName: c.store_name,
          amount,
          periodStart: periodo.start,
          periodEnd: periodo.end,
          dueDate,
        });
      }
    });

    return {
      dryRun: false,
      generated: emitidos.length,
      totalAmount: this.round(emitidos.reduce((sum, r) => sum + r.amount, 0)),
      skippedWithoutPrice,
      trialsConverted: convertidos,
      rows: emitidos,
    };
  }

  /**
   * Pone al día los estados de mora.
   *
   * Es **el proceso aparte** que el resto del módulo daba por hecho: los
   * listados calculan la mora al vuelo con `due_date < CURRENT_DATE`, pero
   * `platform_charges.status` y `store_subscriptions.status` son datos
   * guardados que nadie movía al pasar la fecha. De ahí que el panel —que
   * cuenta estados— y la lista de mora —que cuenta fechas— dijeran cosas
   * distintas.
   *
   * Hace tres cosas, y las tres en los dos sentidos para que correrla dos
   * veces no cambie nada:
   *
   * 1. Cargos vencidos con saldo → `OVERDUE`.
   * 2. Suscripciones vigentes con algún cargo vencido → `OVERDUE`.
   * 3. Suscripciones en `OVERDUE` que ya no tienen ninguno → `ACTIVE`. Sin
   *    esto, anular el último cargo vencido dejaría a la tienda en mora para
   *    siempre.
   *
   * No toca `SUSPENDED` ni `CANCELLED`: esos los decide una persona.
   */
  async refreshOverdueStatuses(): Promise<OverdueRefreshResult> {
    return this.dataSource.transaction(async (manager) => {
      const cargos: unknown = await manager.query(
        `
        UPDATE platform_charges
           SET status = 'OVERDUE', updated_at = CURRENT_TIMESTAMP
         WHERE status IN ('PENDING', 'PARTIAL')
           AND due_date < CURRENT_DATE
           AND (amount - paid_amount) > 0
        RETURNING id
        `,
      );

      const aMora: unknown = await manager.query(
        `
        UPDATE store_subscriptions sub
           SET status = 'OVERDUE', updated_at = CURRENT_TIMESTAMP
          FROM stores s
         WHERE s.id = sub.store_id
           AND s.deleted_at IS NULL
           AND sub.status = 'ACTIVE'
           AND EXISTS (
             SELECT 1 FROM platform_charges c
              WHERE c.store_id = sub.store_id
                AND c.status IN ('PENDING', 'PARTIAL', 'OVERDUE')
                AND c.due_date < CURRENT_DATE
                AND (c.amount - c.paid_amount) > 0
           )
        RETURNING sub.id
        `,
      );

      const alDia: unknown = await manager.query(
        `
        UPDATE store_subscriptions sub
           SET status = 'ACTIVE', updated_at = CURRENT_TIMESTAMP
          FROM stores s
         WHERE s.id = sub.store_id
           AND s.deleted_at IS NULL
           AND sub.status = 'OVERDUE'
           AND NOT EXISTS (
             SELECT 1 FROM platform_charges c
              WHERE c.store_id = sub.store_id
                AND c.status IN ('PENDING', 'PARTIAL', 'OVERDUE')
                AND c.due_date < CURRENT_DATE
                AND (c.amount - c.paid_amount) > 0
           )
        RETURNING sub.id
        `,
      );

      return {
        chargesMarkedOverdue: this.affected(cargos),
        storesMarkedOverdue: this.affected(aMora),
        storesBackToActive: this.affected(alDia),
      };
    });
  }

  /**
   * Suspende una tienda por falta de pago.
   *
   * Es **manual a propósito**: la suspensión automática rompe relaciones
   * comerciales, y quien vende conoce al cliente y sabe si es un despiste o una
   * fuga (docs/plans-and-billing.md, sección 3).
   *
   * Lo que hace en la práctica: el dueño entra en modo restringido —solo ve el
   * motivo y puede exportar su histórico— y sus empleados no entran.
   */
  async suspendStore(
    input: SuspendStoreInput,
    suspendedByUserId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const sub = await this.lockSubscription(manager, input.storeUuid);

      if (sub.status === SubscriptionStatus.SUSPENDED) {
        throw new BadRequestException('La tienda ya está suspendida');
      }
      if (sub.status === SubscriptionStatus.CANCELLED) {
        throw new BadRequestException(
          'La suscripción está cancelada: no hay nada que suspender',
        );
      }

      await manager.query(
        `
        UPDATE store_subscriptions
           SET status = $1,
               suspended_at = CURRENT_TIMESTAMP,
               suspended_by = $2,
               suspension_reason = $3,
               updated_at = CURRENT_TIMESTAMP
         WHERE id = $4
        `,
        [SubscriptionStatus.SUSPENDED, suspendedByUserId, input.reason, sub.id],
      );

      // En la misma transacción: una suspensión sin rastro es justo la que
      // nadie sabe explicar cuando el cliente llama enfadado.
      await this.audit.record(
        {
          action: AuditAction.UPDATE,
          entityType: 'store_subscriptions',
          entityId: input.storeUuid,
          description: `Suspendió ${sub.store_name}: ${input.reason}`,
          userId: suspendedByUserId,
          request,
          storeId: Number(sub.store_id),
          changes: [
            {
              fieldName: 'status',
              oldValue: sub.status,
              newValue: SubscriptionStatus.SUSPENDED,
            },
          ],
        },
        manager,
      );

      return {
        status: 'ok',
        uuid: input.storeUuid,
        message: `${sub.store_name} quedó suspendida`,
      };
    });
  }

  /**
   * Levanta una suspensión a mano.
   *
   * Existe para el error humano —se suspendió a quien no era— porque cobrar ya
   * reactiva solo. No perdona la deuda: si la tienda sigue debiendo, el estado
   * que corresponde es `OVERDUE` y no `ACTIVE`, o desaparecería de la lista de
   * mora sin haber pagado.
   */
  async reactivateStore(
    input: ReactivateStoreInput,
    reactivatedByUserId?: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const sub = await this.lockSubscription(manager, input.storeUuid);

      if (sub.status !== SubscriptionStatus.SUSPENDED) {
        throw new BadRequestException('La tienda no está suspendida');
      }

      // Mora es **cargo vencido**, no cargo con saldo: a quien se le acaba de
      // emitir el mes le quedan cinco días para pagar y no está en mora. Con
      // el criterio de "tiene saldo", el panel contaba una tienda en mora que
      // la lista de mora —que mira `due_date`— no mostraba.
      const vencidos: { total: string }[] = await manager.query(
        `
        SELECT COUNT(*)::bigint AS total
          FROM platform_charges
         WHERE store_id = $1
           AND status IN ('PENDING', 'PARTIAL', 'OVERDUE')
           AND due_date < CURRENT_DATE
           AND (amount - paid_amount) > 0
        `,
        [sub.store_id],
      );
      const conVencidos = Number(vencidos[0]?.total ?? 0);

      const nuevoEstado =
        conVencidos > 0
          ? SubscriptionStatus.OVERDUE
          : SubscriptionStatus.ACTIVE;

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
        [nuevoEstado, sub.id],
      );

      await this.audit.record(
        {
          action: AuditAction.UPDATE,
          entityType: 'store_subscriptions',
          entityId: input.storeUuid,
          description: `Reactivó ${sub.store_name} a mano`,
          userId: reactivatedByUserId,
          storeId: Number(sub.store_id),
          request,
          changes: [
            {
              fieldName: 'status',
              oldValue: SubscriptionStatus.SUSPENDED,
              newValue: nuevoEstado,
            },
          ],
        },
        manager,
      );

      return {
        status: 'ok',
        uuid: input.storeUuid,
        message:
          conVencidos > 0
            ? `${sub.store_name} vuelve a operar, pero sigue en mora`
            : `${sub.store_name} vuelve a operar`,
      };
    });
  }

  /**
   * Anula un cargo emitido por error.
   *
   * No se puede anular uno que ya recibió dinero: habría que devolverlo, y eso
   * es otra operación. El motivo se guarda porque un cargo que desaparece sin
   * explicación es el que nadie sabe justificar cuando el cliente pregunta.
   */
  async cancelCharge(
    input: CancelChargeInput,
    cancelledByUserId?: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const charge = await manager.getRepository(PlatformCharge).findOne({
        where: { uuid: input.chargeUuid },
        lock: { mode: 'pessimistic_write' },
      });
      if (!charge) {
        throw new NotFoundException(`Cargo ${input.chargeUuid} no encontrado`);
      }
      if (charge.status === ChargeStatus.CANCELLED) {
        throw new BadRequestException('El cargo ya está anulado');
      }
      if (this.round(Number(charge.paidAmount)) > 0) {
        throw new BadRequestException(
          'El cargo ya tiene pagos aplicados: no se puede anular',
        );
      }

      await manager.getRepository(PlatformCharge).update(charge.id, {
        status: ChargeStatus.CANCELLED,
        notes: input.reason,
      });

      await this.audit.record(
        {
          action: AuditAction.UPDATE,
          entityType: 'platform_charges',
          entityId: input.chargeUuid,
          description: `Anuló un cargo: ${input.reason}`,
          userId: cancelledByUserId,
          storeId: charge.storeId,
          request,
          changes: [
            {
              fieldName: 'status',
              oldValue: charge.status,
              newValue: ChargeStatus.CANCELLED,
            },
          ],
        },
        manager,
      );

      return { status: 'ok', uuid: input.chargeUuid, message: 'Cargo anulado' };
    });
  }

  /**
   * Carga la suscripción de una tienda y la bloquea para escribir.
   *
   * El `FOR UPDATE` evita que dos personas suspendan y reactiven a la vez y
   * quede el estado de la última que escribió, no el de la última que decidió.
   */
  private async lockSubscription(
    manager: EntityManager,
    storeUuid: string,
  ): Promise<SubscriptionLockRow> {
    const rows: SubscriptionLockRow[] = await manager.query(
      `
      SELECT sub.id, sub.status, sub.store_id, s.name AS store_name
        FROM store_subscriptions sub
        JOIN stores s ON s.id = sub.store_id
       WHERE s.uuid = $1 AND s.deleted_at IS NULL
         FOR UPDATE OF sub
      `,
      [storeUuid],
    );

    const sub = rows[0];
    if (!sub) {
      throw new NotFoundException(
        `La tienda ${storeUuid} no tiene suscripción`,
      );
    }
    return sub;
  }

  /**
   * Fila cruda → fila del listado.
   *
   * Postgres devuelve `numeric` como cadena para no perder precisión; sin esta
   * conversión el front recibiría `"1200.50"` y lo sumaría como texto.
   */
  private toChargeListRow(r: ChargeRow): ChargeListRow {
    const amount = this.round(Number(r.amount));
    const paidAmount = this.round(Number(r.paid_amount));
    const dueDate = this.asDateString(r.due_date);

    // Días vencidos contra hoy en la zona de Nicore, no contra UTC: es la
    // misma fecha con la que se decide a quién se llama.
    const hoy = this.today();
    const diff = Math.floor(
      (Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) /
        86_400_000,
    );

    // Un cargo anulado no debe nada, aunque su monto siga ahí: el importe se
    // conserva para poder explicar qué se emitió, pero no es deuda.
    const pending =
      r.status === ChargeStatus.CANCELLED ? 0 : this.round(amount - paidAmount);

    return {
      uuid: r.uuid,
      storeUuid: r.store_uuid,
      storeName: r.store_name,
      planName: r.plan_name,
      amount,
      paidAmount,
      pending,
      currencyCode: r.currency_code,
      status: r.status,
      periodStart: this.asDateString(r.period_start),
      periodEnd: this.asDateString(r.period_end),
      dueDate,
      daysOverdue: diff > 0 ? diff : 0,
      issuedAt: r.issued_at ? new Date(r.issued_at).toISOString() : null,
    };
  }

  /**
   * Cuántas filas tocó un `UPDATE … RETURNING`.
   *
   * La regla vive en `utils/sql/returning.ts`, no aquí: es una particularidad
   * del ORM y no de la cobranza, y tenerla escrita en tres módulos garantizaba
   * que un día se corrigiera solo en dos. Este método se queda como envoltorio
   * para no tocar sus veinte llamadas.
   */
  private affected(result: unknown): number {
    return affectedRows(result);
  }

  /** Hoy en la zona de Nicore. Ver `dashboards.md`. */
  private today(): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: this.configService.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }

  /**
   * El período mensual que arranca en `desde`. Misma regla que el alta de
   * tiendas: un mes menos un día, con tope en el último del mes cuando el
   * siguiente es más corto —del 31 de enero al 28 de febrero—.
   */
  private periodFrom(desde: string): { start: string; end: string } {
    const [year, month, day] = desde.split('-').map(Number);
    const diasDelMesSiguiente = new Date(
      Date.UTC(year, month + 1, 0),
    ).getUTCDate();

    const fin =
      day > diasDelMesSiguiente
        ? new Date(Date.UTC(year, month, diasDelMesSiguiente))
        : new Date(Date.UTC(year, month, day - 1));

    return { start: desde, end: fin.toISOString().slice(0, 10) };
  }

  /** Suma días a una fecha `YYYY-MM-DD` sin salirse del calendario. */
  private addDays(fecha: string, dias: number): string {
    const [year, month, day] = fecha.split('-').map(Number);
    const d = new Date(Date.UTC(year, month - 1, day + dias));
    return d.toISOString().slice(0, 10);
  }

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

  /** Las columnas `date` pueden llegar como Date según el driver. */
  private asDateString(value: string | Date): string {
    return value instanceof Date ? value.toISOString().slice(0, 10) : value;
  }

  /** Redondea a dos decimales: la moneda de la tabla es `numeric(15,2)`. */
  private round(value: number): number {
    return Math.round(value * 100) / 100;
  }
}
