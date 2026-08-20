import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { AccountingSetupService } from '../../accounting/services/accounting-setup.service';
import { PostingService } from '../../accounting/services/posting.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { CommissionStatus, PaymentMethodType } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { affectedRows, returnedRows } from '../../utils/sql/returning';

type Row = Record<string, string | null>;

const money = (value: string | null): number => Number(value ?? 0);
const round = (value: number): number => Math.round(value * 100) / 100;
const cents = (value: number): number => Math.round(value * 100);

/**
 * Aprobar, liquidar y pagar comisiones.
 *
 * El recorrido es de tres pasos y cada uno significa algo distinto:
 *
 * 1. **Devengado** (`PENDING`): el motor lo calculó. Es lo que el vendedor ya
 *    ganó, pero nadie lo ha revisado.
 * 2. **Aprobado** (`APPROVED`): el dueño lo revisó y lo autoriza. Aquí nace la
 *    deuda con el vendedor, y aquí se contabiliza.
 * 3. **Pagado** (`PAID`): la plata salió, con su liquidación como documento.
 *
 * Los tres pasos existen porque **una comisión se discute**. Sin el paso de
 * aprobación, el motor pagaría automáticamente lo que calculó, y una regla mal
 * configurada se convertiría en plata entregada antes de que nadie la mirara.
 *
 * ## Los ajustes en negativo
 *
 * Una devolución produce un asiento de comisión negativo —un descuento de lo ya
 * ganado—. Esos asientos **también se aprueban y se liquidan**, y en la
 * liquidación restan. Es lo que evita el caso injusto en las dos direcciones: el
 * vendedor no pierde una comisión que ya cobró por una devolución de tres meses
 * después, y el negocio no paga por una venta que se deshizo.
 *
 * Una liquidación **no puede quedar negativa**: si los ajustes se comen todo lo
 * ganado del período, lo que sobra se queda pendiente para el siguiente. Pagar
 * en negativo sería cobrarle al vendedor, y eso no se hace desde una pantalla de
 * comisiones.
 */
@Injectable()
export class CommissionSettlementsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly posting: PostingService,
    private readonly accounting: AccountingSetupService,
  ) {}

  // ─── Aprobar ──────────────────────────────────────────────────────────────

  /**
   * Aprueba lo devengado de una persona en un rango.
   *
   * Aprueba **todo lo pendiente del rango**, positivo y negativo, y no una
   * selección: aprobar solo lo que suma y dejar los descuentos para después
   * sería elegir a conveniencia, y el saldo del vendedor mentiría.
   */
  async approve(
    scope: TenantScope,
    input: {
      storeUuid: string;
      employeeUuid: string;
      from: string;
      to: string;
    },
    userId: number,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const { storeId, employeeId, employeeName, timezone } =
        await this.employee(
          manager,
          scope,
          input.storeUuid,
          input.employeeUuid,
        );

      // La fecha se compara en la zona de la tienda: `calculated_at::date` en
      // UTC deja fuera todo lo calculado despues de las seis de la tarde, que
      // en una tienda que cierra a las ocho es media jornada.
      const rows: unknown = await manager.query(
        `UPDATE commission_entries
            SET status = $5::commission_status
          WHERE store_id = $1 AND employee_id = $2
            AND status = 'PENDING'
            AND (calculated_at AT TIME ZONE $6)::date
                  BETWEEN $3::date AND $4::date
          RETURNING id, commission_amount`,
        [
          storeId,
          employeeId,
          input.from,
          input.to,
          CommissionStatus.APPROVED,
          timezone,
        ],
      );

      // `UPDATE … RETURNING` devuelve `[filas, contador]` en TypeORM, no las
      // filas sueltas. Sin esto, aprobar cinco comisiones de 165 cordobas
      // informaba "2 comisiones por 0.00" y no contabilizaba nada.
      const list = returnedRows<{ commission_amount: string }>(rows);
      if (list.length === 0) {
        throw new ConflictException(
          `${employeeName} no tiene comisiones pendientes en ese rango.`,
        );
      }

      const total = round(
        list.reduce((sum, row) => sum + money(row.commission_amount), 0),
      );

      // El devengo se contabiliza al aprobarse, que es cuando nace la deuda con
      // la persona. Si la tienda no lleva libros, se salta sin ruido.
      await this.postAccrual(manager, {
        storeId,
        employeeId,
        employeeName,
        amount: total,
        date: input.to,
        userId,
      });

      return {
        status: 'success',
        uuid: input.employeeUuid,
        message: `Se aprobaron ${list.length} comisión(es) de ${employeeName} por ${total.toFixed(2)}.`,
      };
    });
  }

  /**
   * Devuelve a pendiente lo aprobado que todavía no se pagó.
   *
   * Hace falta porque aprobar es un juicio y un juicio se puede corregir. Lo
   * pagado no se toca: para eso está la cancelación de la liquidación.
   *
   * **Deshace también el asiento.** Aprobar contabiliza el gasto y la deuda con
   * la persona; devolver a pendiente sin escribir el asiento contrario dejaba el
   * gasto en los libros con la comisión otra vez sin aprobar, y al volver a
   * aprobarla se contabilizaba **una segunda vez**: el mismo devengo, dos veces
   * en el estado de resultados y dos veces en la cuenta por pagar. El devengo no
   * lleva enlace al documento de origen —no hay documento, es un juicio— así que
   * el índice de idempotencia no lo cubre y nada lo habría frenado.
   */
  async unapprove(
    scope: TenantScope,
    input: {
      storeUuid: string;
      employeeUuid: string;
      from: string;
      to: string;
    },
    userId: number,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const { storeId, employeeId, employeeName, timezone } =
        await this.employee(
          manager,
          scope,
          input.storeUuid,
          input.employeeUuid,
        );

      const rows: unknown = await manager.query(
        `UPDATE commission_entries
            SET status = 'PENDING'::commission_status
          WHERE store_id = $1 AND employee_id = $2
            AND status = 'APPROVED' AND settlement_id IS NULL
            AND (calculated_at AT TIME ZONE $5)::date
                  BETWEEN $3::date AND $4::date
          RETURNING id, commission_amount`,
        [storeId, employeeId, input.from, input.to, timezone],
      );

      const list = returnedRows<{ commission_amount: string }>(rows);
      if (list.length === 0) {
        throw new ConflictException(
          `${employeeName} no tiene comisiones aprobadas sin liquidar en ese rango.`,
        );
      }

      const total = round(
        list.reduce((sum, row) => sum + money(row.commission_amount), 0),
      );

      await this.postAccrual(manager, {
        storeId,
        employeeId,
        employeeName,
        amount: -total,
        date: input.to,
        userId,
        isReversal: true,
      });

      return {
        status: 'success',
        uuid: input.employeeUuid,
        message: `${list.length} comisión(es) vuelven a pendiente.`,
      };
    });
  }

  /**
   * Cancela un asiento de comisión con su motivo.
   *
   * Solo si no está liquidado. Un asiento cancelado sale del cálculo de lo
   * devengado, así que el motor lo volverá a crear en el próximo barrido si la
   * venta sigue cobrada —y eso es lo correcto: cancelar es "esta línea está
   * mal", no "esta venta no comisiona"—. Para lo segundo se corrige la regla.
   */
  async cancelEntry(
    scope: TenantScope,
    uuid: string,
    reason: string,
  ): Promise<SuccessResponse> {
    if (reason.trim().length < 4) {
      throw new BadRequestException('Escribí por qué se cancela.');
    }

    const rows: unknown = await this.dataSource.query(
      `UPDATE commission_entries
          SET status = 'CANCELLED'::commission_status, reversal_reason = $3
        WHERE uuid = $1 AND store_id = ANY($2::bigint[])
          AND status IN ('PENDING', 'APPROVED')
          AND settlement_id IS NULL
        RETURNING id`,
      [uuid, scope.effectiveStoreIds, reason.trim()],
    );
    if (affectedRows(rows) === 0) {
      throw new ConflictException(
        'Esa comisión no existe, o ya está liquidada y no se puede cancelar. Para deshacer un pago, cancelá la liquidación.',
      );
    }

    return {
      status: 'success',
      uuid,
      message:
        'Comisión cancelada. Ojo: si la venta sigue cobrada, el próximo cálculo la volverá a crear — para que no comisione hay que corregir la regla.',
    };
  }

  // ─── Liquidar ─────────────────────────────────────────────────────────────

  /**
   * Arma la liquidación de una persona con todo lo aprobado del rango.
   *
   * La liquidación es el documento que se le entrega: dice qué se incluyó, por
   * cuánto y de qué período. Sin ella, "te pagué las comisiones de agosto" no se
   * puede comprobar.
   */
  async createSettlement(
    scope: TenantScope,
    input: {
      storeUuid: string;
      employeeUuid: string;
      from: string;
      to: string;
      notes?: string;
    },
    userId: number,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const { storeId, employeeId, employeeName, timezone } =
        await this.employee(
          manager,
          scope,
          input.storeUuid,
          input.employeeUuid,
        );

      const [totals]: Row[] = await manager.query(
        `SELECT count(*)::text AS total,
                coalesce(sum(commission_amount), 0) AS monto
           FROM commission_entries
          WHERE store_id = $1 AND employee_id = $2
            AND status = 'APPROVED' AND settlement_id IS NULL
            AND (calculated_at AT TIME ZONE $5)::date
                  BETWEEN $3::date AND $4::date`,
        [storeId, employeeId, input.from, input.to, timezone],
      );

      const count = Number(totals.total);
      const amount = round(money(totals.monto));

      if (count === 0) {
        throw new ConflictException(
          `${employeeName} no tiene comisiones aprobadas sin liquidar en ese rango. Aprobá lo devengado primero.`,
        );
      }
      if (amount < 0) {
        throw new ConflictException(
          `La liquidación saldría en ${amount.toFixed(2)}: los ajustes por devolución se comen lo ganado del período. No se puede liquidar en negativo —sería cobrarle al vendedor—; dejalo pendiente y se compensa con lo del período siguiente.`,
        );
      }
      if (cents(amount) === 0) {
        throw new ConflictException(
          'La liquidación saldría en cero. Lo ganado y los ajustes se cancelan entre sí, así que no hay nada que pagar.',
        );
      }

      const [numbered]: Row[] = await manager.query(
        `SELECT 'LQ-' || lpad((count(*) + 1)::text, 6, '0') AS numero
           FROM commission_settlements WHERE store_id = $1`,
        [storeId],
      );

      const uuid = uuidv4();
      const [settlement]: Row[] = await manager.query(
        `INSERT INTO commission_settlements
           (uuid, store_id, employee_id, settlement_number, period_start,
            period_end, entry_count, total_amount, status, notes, created_by)
         VALUES ($1, $2, $3, $4, $5::date, $6::date, $7, $8::numeric,
                 'DRAFT', $9, $10)
         RETURNING id::text AS id`,
        [
          uuid,
          storeId,
          employeeId,
          numbered.numero,
          input.from,
          input.to,
          count,
          amount,
          input.notes?.trim() || null,
          userId,
        ],
      );

      // Las comisiones quedan enganchadas a la liquidación: desde aquí no se
      // pueden meter en otra ni cancelarse por separado.
      await manager.query(
        `UPDATE commission_entries
            SET settlement_id = $5
          WHERE store_id = $1 AND employee_id = $2
            AND status = 'APPROVED' AND settlement_id IS NULL
            AND (calculated_at AT TIME ZONE $6)::date
                  BETWEEN $3::date AND $4::date`,
        [
          storeId,
          employeeId,
          input.from,
          input.to,
          Number(settlement.id),
          timezone,
        ],
      );

      return {
        status: 'success',
        uuid,
        message: `Liquidación ${numbered.numero} de ${employeeName}: ${count} comisión(es) por ${amount.toFixed(2)}.`,
      };
    });
  }

  /**
   * Paga una liquidación.
   *
   * En efectivo sale de la caja abierta y escribe su movimiento de gaveta: la
   * plata que sale de la gaveta tiene que aparecer en el arqueo, o el turno
   * cerraría con un faltante que nadie sabe explicar.
   */
  async paySettlement(
    scope: TenantScope,
    input: {
      storeUuid: string;
      uuid: string;
      paymentMethodUuid?: string;
      reference?: string;
    },
    userId: number,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const [settlement]: Row[] = await manager.query(
        `SELECT s.id::text AS id, s.store_id::text AS store_id,
                s.employee_id::text AS employee_id, s.settlement_number,
                s.total_amount, s.status, s.period_end::text AS period_end,
                btrim(e.firstname || ' ' || e.lastname) AS employee_name
           FROM commission_settlements s
           JOIN employees e ON e.id = s.employee_id
          WHERE s.uuid = $1 AND s.store_id = ANY($2::bigint[])
          FOR UPDATE OF s`,
        [input.uuid, scope.effectiveStoreIds],
      );
      if (!settlement) {
        throw new NotFoundException('Esa liquidación no existe.');
      }
      if (settlement.status === 'PAID') {
        throw new ConflictException(
          `La liquidación ${settlement.settlement_number} ya está pagada.`,
        );
      }
      if (settlement.status === 'CANCELLED') {
        throw new ConflictException(
          `La liquidación ${settlement.settlement_number} está cancelada.`,
        );
      }

      const storeId = Number(settlement.store_id);
      const amount = round(money(settlement.total_amount));

      const method = input.paymentMethodUuid
        ? await this.method(manager, storeId, input.paymentMethodUuid)
        : null;
      const isCash =
        method === null || method.type === String(PaymentMethodType.CASH);

      let sessionId: number | null = null;
      if (isCash) {
        const [session]: Row[] = await manager.query(
          `SELECT se.id::text AS id
             FROM cash_register_sessions se
             JOIN cash_registers cr ON cr.id = se.cash_register_id
             JOIN store_branches b  ON b.id = cr.store_branch_id
            WHERE b.store_id = $1 AND se.status = 'OPEN'
            ORDER BY se.opened_at DESC LIMIT 1`,
          [storeId],
        );
        if (!session) {
          throw new BadRequestException(
            'Para pagar en efectivo hace falta una caja abierta: la plata sale de la gaveta y tiene que quedar registrada, o el arqueo cerraría con un faltante sin explicación.',
          );
        }
        sessionId = Number(session.id);
      }

      await manager.query(
        `UPDATE commission_settlements
            SET status = 'PAID', paid_at = now(), paid_by = $2,
                payment_method_id = $3, reference = $4, updated_at = now()
          WHERE id = $1`,
        [
          Number(settlement.id),
          userId,
          method?.id ?? null,
          input.reference?.trim() || null,
        ],
      );

      await manager.query(
        `UPDATE commission_entries
            SET status = 'PAID'::commission_status, paid_at = now()
          WHERE settlement_id = $1`,
        [Number(settlement.id)],
      );

      if (sessionId !== null) {
        await manager.query(
          `INSERT INTO cash_movements
             (uuid, cash_session_id, movement_type, amount, reference,
              description, created_by)
           VALUES ($1, $2, 'WITHDRAWAL'::cash_movement_type, $3::numeric, $4,
                   $5, $6)`,
          [
            uuidv4(),
            sessionId,
            amount,
            settlement.settlement_number,
            `Comisiones de ${settlement.employee_name}`,
            userId,
          ],
        );
      }

      const entryId = await this.postPayment(manager, {
        storeId,
        employeeId: Number(settlement.employee_id),
        employeeName: settlement.employee_name as string,
        amount,
        isCash,
        date: settlement.period_end as string,
        number: settlement.settlement_number as string,
        userId,
      });

      if (entryId !== null) {
        await manager.query(
          `UPDATE commission_settlements SET journal_entry_id = $2 WHERE id = $1`,
          [Number(settlement.id), entryId],
        );
      }

      return {
        status: 'success',
        uuid: input.uuid,
        message: `Liquidación ${settlement.settlement_number} pagada: ${amount.toFixed(2)} a ${settlement.employee_name}.`,
      };
    });
  }

  /**
   * Cancela una liquidación y suelta sus comisiones.
   *
   * Solo en borrador: una liquidación pagada no se cancela, porque la plata ya
   * salió. Para deshacer un pago hay que registrar la devolución del dinero, que
   * es otra cosa y no cabe en esta pantalla.
   */
  async cancelSettlement(
    scope: TenantScope,
    uuid: string,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const [settlement]: Row[] = await manager.query(
        `SELECT id::text AS id, settlement_number, status
           FROM commission_settlements
          WHERE uuid = $1 AND store_id = ANY($2::bigint[])
          FOR UPDATE`,
        [uuid, scope.effectiveStoreIds],
      );
      if (!settlement) {
        throw new NotFoundException('Esa liquidación no existe.');
      }
      if (settlement.status === 'PAID') {
        throw new ConflictException(
          `La liquidación ${settlement.settlement_number} ya está pagada: la plata salió. Cancelarla dejaría al vendedor cobrando dos veces lo mismo.`,
        );
      }
      if (settlement.status === 'CANCELLED') {
        throw new ConflictException('Ya está cancelada.');
      }

      // Las comisiones vuelven a estar aprobadas y sin liquidar, listas para
      // entrar en otra.
      await manager.query(
        `UPDATE commission_entries
            SET settlement_id = NULL
          WHERE settlement_id = $1`,
        [Number(settlement.id)],
      );

      await manager.query(
        `UPDATE commission_settlements
            SET status = 'CANCELLED', updated_at = now()
          WHERE id = $1`,
        [Number(settlement.id)],
      );

      return {
        status: 'success',
        uuid,
        message: `Liquidación ${settlement.settlement_number} cancelada. Sus comisiones vuelven a estar disponibles.`,
      };
    });
  }

  // ─── Contabilidad ─────────────────────────────────────────────────────────

  /**
   * El asiento del devengo: nace el gasto y la deuda con la persona.
   *
   * **Se salta en silencio si la tienda no lleva libros.** Las comisiones tienen
   * que funcionar en una pulpería que no activó contabilidad; exigirla para
   * aprobar una comisión sería atar dos módulos que no dependen uno del otro.
   *
   * Cuando sí los lleva, el asiento se escribe con `PostingService`, el mismo
   * que usa el motor contable: así el cuadre, el período abierto y los enlaces se
   * comprueban una sola vez y en un solo sitio.
   */
  private async postAccrual(
    manager: EntityManager,
    input: {
      storeId: number;
      employeeId: number;
      employeeName: string;
      amount: number;
      date: string;
      userId: number;
      /** Cuando se deshace la aprobación, el concepto dice eso y no "devengadas". */
      isReversal?: boolean;
    },
  ): Promise<void> {
    if (cents(input.amount) === 0) return;
    if (!(await this.accounting.isActive(input.storeId))) return;

    const expense = await this.accounting.mappedAccount(
      manager,
      input.storeId,
      'COMMISSION_EXPENSE',
    );
    const payable = await this.accounting.mappedAccount(
      manager,
      input.storeId,
      'COMMISSIONS_PAYABLE',
    );

    // Un devengo negativo —la suma de los ajustes supera lo ganado— se asienta
    // con los lados cambiados en vez de con importes negativos: un cargo
    // negativo no es un cargo, es un abono.
    const isPositive = input.amount > 0;
    const absolute = Math.abs(input.amount);

    await this.posting.write(manager, {
      storeId: input.storeId,
      journalCode: 'NOM',
      date: input.date,
      description: input.isReversal
        ? `Reverso del devengo de comisiones de ${input.employeeName}`
        : `Comisiones devengadas de ${input.employeeName}`,
      sourceType: null,
      sourceId: null,
      reference: null,
      lines: isPositive
        ? [
            {
              accountId: expense,
              debit: absolute,
              credit: 0,
              employeeId: input.employeeId,
            },
            {
              accountId: payable,
              debit: 0,
              credit: absolute,
              employeeId: input.employeeId,
            },
          ]
        : [
            {
              accountId: payable,
              debit: absolute,
              credit: 0,
              employeeId: input.employeeId,
            },
            {
              accountId: expense,
              debit: 0,
              credit: absolute,
              employeeId: input.employeeId,
            },
          ],
      userId: input.userId,
    });
  }

  /** El asiento del pago: baja la deuda y sale la plata. */
  private async postPayment(
    manager: EntityManager,
    input: {
      storeId: number;
      employeeId: number;
      employeeName: string;
      amount: number;
      isCash: boolean;
      date: string;
      number: string;
      userId: number;
    },
  ): Promise<number | null> {
    if (cents(input.amount) === 0) return null;
    if (!(await this.accounting.isActive(input.storeId))) return null;

    const payable = await this.accounting.mappedAccount(
      manager,
      input.storeId,
      'COMMISSIONS_PAYABLE',
    );
    const cash = await this.accounting.mappedAccount(
      manager,
      input.storeId,
      input.isCash ? 'CASH' : 'BANK',
    );

    // `write` devuelve el id del asiento, así que la liquidación puede guardar
    // a cuál fue sin buscarlo después.
    return this.posting.write(manager, {
      storeId: input.storeId,
      journalCode: 'NOM',
      date: input.date,
      description: `Pago de comisiones a ${input.employeeName} · ${input.number}`,
      sourceType: null,
      sourceId: null,
      reference: input.number,
      lines: [
        {
          accountId: payable,
          debit: input.amount,
          credit: 0,
          employeeId: input.employeeId,
        },
        { accountId: cash, debit: 0, credit: input.amount },
      ],
      userId: input.userId,
    });
  }

  // ─── Ayudas ───────────────────────────────────────────────────────────────

  private async employee(
    manager: EntityManager,
    scope: TenantScope,
    storeUuid: string,
    employeeUuid: string,
  ): Promise<{
    storeId: number;
    employeeId: number;
    employeeName: string;
    timezone: string;
  }> {
    const [row]: Row[] = await manager.query(
      `SELECT s.id::text AS store_id, e.id::text AS employee_id,
              btrim(e.firstname || ' ' || e.lastname) AS name,
              coalesce(s.timezone, 'America/Managua') AS timezone
         FROM stores s
         JOIN employees e ON e.store_id = s.id
        WHERE s.uuid = $1 AND s.id = ANY($3::bigint[])
          AND e.uuid = $2 AND e.deleted_at IS NULL`,
      [storeUuid, employeeUuid, scope.effectiveStoreIds],
    );
    if (!row) throw new NotFoundException('Esa persona no existe.');
    return {
      storeId: Number(row.store_id),
      employeeId: Number(row.employee_id),
      employeeName: row.name as string,
      timezone: row.timezone as string,
    };
  }

  private async method(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<{ id: number; type: string }> {
    const [row]: Row[] = await manager.query(
      `SELECT id::text AS id, type::text AS type FROM payment_methods
        WHERE uuid = $1 AND store_id = $2 AND is_active = true`,
      [uuid, storeId],
    );
    if (!row) throw new NotFoundException('Esa forma de pago no existe.');
    return { id: Number(row.id), type: row.type as string };
  }
}
