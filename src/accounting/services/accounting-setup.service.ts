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
import { AccountingPeriodStatus, JournalEntryStatus } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { CHART, JOURNALS, MAPPINGS } from './chart-of-accounts';

type Row = Record<string, string | null>;

/**
 * El armado de la contabilidad de una tienda.
 *
 * Se activa a mano y no en el alta de la tienda, a propósito: la mayoría de las
 * pulperías no lleva libros, y sembrarle treinta y seis cuentas a quien nunca
 * las va a mirar le pone una pantalla más en el menú y ninguna respuesta. El
 * día que contrata un contador, activa.
 *
 * **Los períodos se crean solos, mes a mes.** No hay pantalla de "abrir el mes
 * de septiembre": si el 1 de septiembre entra una venta y el período no existe,
 * el asiento no tendría dónde ir y la venta —que ya ocurrió— quedaría sin
 * contabilizar. El período se crea al necesitarlo.
 */
@Injectable()
export class AccountingSetupService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ─── Activación ───────────────────────────────────────────────────────────

  /**
   * Siembra el plan de cuentas, los diarios y los enlaces.
   *
   * Va en una transacción entera porque una contabilidad a medio sembrar es
   * peor que ninguna: con el plan puesto y los enlaces a medias, el motor
   * contabilizaría unas cosas y otras no, y el balance saldría descuadrado sin
   * que nada avisara.
   *
   * Es **idempotente**: volver a activar no duplica nada y sirve para traer
   * cuentas nuevas si el plan de la aplicación crece. Lo que ya existe se
   * respeta —los nombres que la tienda haya cambiado se quedan como están—.
   */
  async activate(
    scope: TenantScope,
    storeUuid: string,
  ): Promise<SuccessResponse> {
    const storeId = await this.storeId(scope, storeUuid);

    return this.dataSource.transaction(async (manager) => {
      const accounts = new Map<string, number>();

      // Dos pasadas sobre el plan: la primera crea las cuentas sin madre y la
      // segunda las enlaza. En una sola pasada habría que confiar en que el
      // orden del arreglo pone siempre a la madre antes que a la hija, y eso
      // es una invariante que nadie recordaría al añadir una cuenta.
      for (const account of CHART) {
        const [existing]: Row[] = await manager.query(
          `SELECT id::text AS id FROM accounts
            WHERE store_id = $1 AND code = $2`,
          [storeId, account.code],
        );

        if (existing) {
          accounts.set(account.code, Number(existing.id));
          continue;
        }

        const [created]: Row[] = await manager.query(
          `INSERT INTO accounts
             (uuid, store_id, code, name, account_type, normal_balance,
              description, is_system, is_control_account, allow_manual_entries,
              is_active)
           VALUES ($1, $2, $3, $4, $5::accounting_account_type,
                   $6::accounting_normal_balance, $7, true, $8, $9, true)
           RETURNING id::text AS id`,
          [
            uuidv4(),
            storeId,
            account.code,
            account.name,
            account.type,
            account.balance,
            account.description,
            account.isControl,
            // Una cuenta de control no recibe movimientos: un cargo directo a
            // "ACTIVO" deja el mayor sin saber en qué activo entró la plata.
            !account.isControl,
          ],
        );
        accounts.set(account.code, Number(created.id));
      }

      for (const account of CHART) {
        if (!account.parent) continue;
        await manager.query(
          `UPDATE accounts SET parent_id = $1
            WHERE id = $2 AND parent_id IS DISTINCT FROM $1`,
          [accounts.get(account.parent), accounts.get(account.code)],
        );
      }

      for (const journal of JOURNALS) {
        await manager.query(
          `INSERT INTO accounting_journals
             (uuid, store_id, code, name, description, is_system, is_active)
           VALUES ($1, $2, $3, $4, $5, true, true)
           ON CONFLICT (store_id, code) DO NOTHING`,
          [uuidv4(), storeId, journal.code, journal.name, journal.description],
        );
      }

      for (const mapping of MAPPINGS) {
        const accountId = accounts.get(mapping.account);
        if (!accountId) {
          throw new BadRequestException(
            `El enlace ${mapping.code} apunta a la cuenta ${mapping.account}, que no está en el plan.`,
          );
        }
        await manager.query(
          `INSERT INTO accounting_account_mappings
             (uuid, store_id, mapping_code, account_id, description, is_active)
           VALUES ($1, $2, $3, $4, $5, true)
           ON CONFLICT (store_id, mapping_code) DO NOTHING`,
          [uuidv4(), storeId, mapping.code, accountId, mapping.description],
        );
      }

      // El período del mes en curso, para que el motor tenga dónde asentar
      // desde el primer minuto.
      await this.ensurePeriod(
        manager,
        storeId,
        await this.todayInStore(storeId),
      );

      return {
        status: 'success',
        uuid: storeUuid,
        message: `Contabilidad activada con ${CHART.length} cuentas y ${JOURNALS.length} diarios.`,
      };
    });
  }

  // ─── Períodos ─────────────────────────────────────────────────────────────

  /**
   * Devuelve el período que contiene esa fecha, creándolo si hace falta.
   *
   * Los períodos son meses naturales. Se podría dejar elegir el largo, pero un
   * negocio que lleva libros los cierra por mes porque así declara el impuesto,
   * y ofrecer períodos de otro largo invita a un desfase entre lo que dice el
   * libro y lo que dice la declaración.
   */
  async ensurePeriod(
    manager: EntityManager,
    storeId: number,
    date: string,
  ): Promise<{ id: number; status: AccountingPeriodStatus }> {
    const [found]: Row[] = await manager.query(
      `SELECT id::text AS id, status FROM accounting_periods
        WHERE store_id = $1 AND $2::date BETWEEN start_date AND end_date`,
      [storeId, date],
    );
    if (found) {
      return {
        id: Number(found.id),
        status: found.status as AccountingPeriodStatus,
      };
    }

    /*
     * Los límites del mes se calculan en SQL y no en JavaScript: `date_trunc`
     * resuelve febrero y los meses de 31 sin casos especiales, y sobre todo no
     * depende de la zona horaria del proceso.
     *
     * El nombre se arma con la lista de meses **escrita aquí** y no con
     * `to_char(…, 'TMMonth')`. El prefijo `TM` traduce según el `lc_time` del
     * servidor de base de datos, que en la imagen de Postgres es `en_US`: los
     * períodos se llamaban «August 2026» en una aplicación que está entera en
     * español. Peor que feo, era **dependiente del entorno** — el mismo código
     * daba nombres distintos según dónde corriera la base.
     */
    const [created]: Row[] = await manager.query(
      `INSERT INTO accounting_periods
         (uuid, store_id, name, start_date, end_date, status)
       SELECT $1, $2,
              (ARRAY['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio',
                     'Agosto','Septiembre','Octubre','Noviembre','Diciembre'])
                [extract(month from $3::date)::int]
                || ' ' || to_char($3::date, 'YYYY'),
              date_trunc('month', $3::date)::date,
              (date_trunc('month', $3::date) + interval '1 month - 1 day')::date,
              'OPEN'::accounting_period_status
       ON CONFLICT (store_id, start_date, end_date) DO NOTHING
       RETURNING id::text AS id, status`,
      [uuidv4(), storeId, date],
    );

    if (created) {
      return {
        id: Number(created.id),
        status: created.status as AccountingPeriodStatus,
      };
    }

    // Otra petición lo creó entre el SELECT y el INSERT. Se vuelve a leer.
    const [again]: Row[] = await manager.query(
      `SELECT id::text AS id, status FROM accounting_periods
        WHERE store_id = $1 AND $2::date BETWEEN start_date AND end_date`,
      [storeId, date],
    );
    return {
      id: Number(again.id),
      status: again.status as AccountingPeriodStatus,
    };
  }

  /**
   * Cierra un período y lleva su resultado al patrimonio.
   *
   * El cierre no es una marca: es un asiento. Se saldan todas las cuentas de
   * ingreso y de gasto contra "Resultado del período", que es lo que deja el
   * estado de resultados del mes siguiente arrancando en cero. Sin ese asiento,
   * las ventas de enero seguirían sumando en el resultado de febrero.
   *
   * **Un período con asientos en borrador no se cierra.** Un borrador es una
   * operación que alguien empezó a contabilizar y no terminó; cerrar sobre él
   * lo deja fuera del resultado para siempre, porque después el período ya no
   * acepta asientos.
   */
  async closePeriod(
    scope: TenantScope,
    uuid: string,
    userId: number,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const [period]: Row[] = await manager.query(
        `SELECT p.id::text AS id, p.store_id::text AS store_id, p.name,
                p.status, p.end_date
           FROM accounting_periods p
          WHERE p.uuid = $1 AND p.store_id = ANY($2::bigint[])
          FOR UPDATE`,
        [uuid, scope.effectiveStoreIds],
      );
      if (!period) throw new NotFoundException('Ese período no existe.');
      if (period.status !== AccountingPeriodStatus.OPEN) {
        throw new ConflictException(
          `El período ${period.name} ya está cerrado.`,
        );
      }

      const storeId = Number(period.store_id);
      const periodId = Number(period.id);

      const [drafts]: Row[] = await manager.query(
        `SELECT count(*) AS total FROM journal_entries
          WHERE accounting_period_id = $1 AND status = 'DRAFT'`,
        [periodId],
      );
      if (Number(drafts.total) > 0) {
        throw new ConflictException(
          `El período tiene ${drafts.total} asiento(s) en borrador. Contabilizalos o anulalos antes de cerrar: después el período ya no acepta asientos y quedarían fuera del resultado.`,
        );
      }

      // El saldo de cada cuenta de resultado, con su signo natural.
      const balances: Row[] = await manager.query(
        `SELECT l.account_id::text AS account_id,
                a.normal_balance,
                sum(l.debit)  AS debit,
                sum(l.credit) AS credit
           FROM journal_entry_lines l
           JOIN journal_entries e ON e.id = l.journal_entry_id
           JOIN accounts a        ON a.id = l.account_id
          WHERE e.accounting_period_id = $1
            AND e.status = 'POSTED'
            AND a.account_type IN ('REVENUE', 'EXPENSE')
          GROUP BY l.account_id, a.normal_balance
         HAVING sum(l.debit) <> sum(l.credit)`,
        [periodId],
      );

      if (balances.length > 0) {
        const lines: Array<{
          accountId: number;
          debit: number;
          credit: number;
        }> = [];
        let result = 0;

        for (const row of balances) {
          const debit = Number(row.debit);
          const credit = Number(row.credit);
          // Se salda al revés de como quedó: si la cuenta tiene saldo
          // acreedor, se carga; si deudor, se abona.
          const net = credit - debit;
          if (net > 0) {
            lines.push({
              accountId: Number(row.account_id),
              debit: net,
              credit: 0,
            });
          } else {
            lines.push({
              accountId: Number(row.account_id),
              debit: 0,
              credit: -net,
            });
          }
          result += net;
        }

        const resultAccount = await this.mappedAccount(
          manager,
          storeId,
          'PERIOD_RESULT',
        );
        // La contrapartida: el resultado del período. Positivo es utilidad y va
        // al haber, porque el patrimonio crece.
        if (result > 0) {
          lines.push({ accountId: resultAccount, debit: 0, credit: result });
        } else if (result < 0) {
          lines.push({ accountId: resultAccount, debit: -result, credit: 0 });
        }

        await this.writeClosingEntry(
          manager,
          storeId,
          periodId,
          period.end_date as string,
          `Cierre de ${period.name}`,
          lines,
          userId,
        );
      }

      await manager.query(
        `UPDATE accounting_periods
            SET status = 'CLOSED'::accounting_period_status,
                closed_at = now(), closed_by = $2, updated_at = now()
          WHERE id = $1`,
        [periodId, userId],
      );

      return {
        status: 'success',
        uuid,
        message: `${period.name} cerrado. Los ingresos y gastos quedaron saldados contra el resultado del período.`,
      };
    });
  }

  /**
   * Reabre un período cerrado y revierte su asiento de cierre.
   *
   * Se puede reabrir porque en un negocio real aparece una factura de agosto en
   * septiembre, y la alternativa —asentarla en septiembre— deja el resultado de
   * los dos meses mal. Lo que **no** se puede es reabrir un período `LOCKED`:
   * ese es el que ya se declaró al fisco, y cambiarlo significaría que el libro
   * y la declaración dejan de decir lo mismo.
   */
  async reopenPeriod(
    scope: TenantScope,
    uuid: string,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const [period]: Row[] = await manager.query(
        `SELECT id::text AS id, store_id::text AS store_id, name, status
           FROM accounting_periods
          WHERE uuid = $1 AND store_id = ANY($2::bigint[])
          FOR UPDATE`,
        [uuid, scope.effectiveStoreIds],
      );
      if (!period) throw new NotFoundException('Ese período no existe.');
      if (period.status === AccountingPeriodStatus.OPEN) {
        throw new ConflictException(
          `El período ${period.name} ya está abierto.`,
        );
      }
      if (period.status === AccountingPeriodStatus.LOCKED) {
        throw new ConflictException(
          `El período ${period.name} está bloqueado porque ya se declaró. Los ajustes van con un asiento en el período abierto, no reabriendo este.`,
        );
      }

      // El asiento de cierre se anula, no se borra: el libro tiene que poder
      // contar que se cerró y se volvió a abrir.
      await manager.query(
        `UPDATE journal_entries
            SET status = 'VOIDED'::journal_entry_status, updated_at = now()
          WHERE accounting_period_id = $1
            AND source_type = 'PERIOD_CLOSE'
            AND status = 'POSTED'`,
        [Number(period.id)],
      );

      await manager.query(
        `UPDATE accounting_periods
            SET status = 'OPEN'::accounting_period_status,
                closed_at = NULL, closed_by = NULL, updated_at = now()
          WHERE id = $1`,
        [Number(period.id)],
      );

      return {
        status: 'success',
        uuid,
        message: `${period.name} reabierto y su asiento de cierre anulado.`,
      };
    });
  }

  /** Bloquea un período: es el que ya se declaró y no se vuelve a tocar. */
  async lockPeriod(scope: TenantScope, uuid: string): Promise<SuccessResponse> {
    const [period]: Row[] = await this.dataSource.query(
      `SELECT id::text AS id, name, status FROM accounting_periods
        WHERE uuid = $1 AND store_id = ANY($2::bigint[])`,
      [uuid, scope.effectiveStoreIds],
    );
    if (!period) throw new NotFoundException('Ese período no existe.');
    if (period.status === AccountingPeriodStatus.OPEN) {
      throw new ConflictException(
        `Hay que cerrar ${period.name} antes de bloquearlo: el bloqueo es para el período ya declarado.`,
      );
    }
    if (period.status === AccountingPeriodStatus.LOCKED) {
      throw new ConflictException(`${period.name} ya está bloqueado.`);
    }

    await this.dataSource.query(
      `UPDATE accounting_periods
          SET status = 'LOCKED'::accounting_period_status, updated_at = now()
        WHERE id = $1`,
      [Number(period.id)],
    );

    return {
      status: 'success',
      uuid,
      message: `${period.name} bloqueado. Ya no acepta cambios.`,
    };
  }

  // ─── Ayudas compartidas ───────────────────────────────────────────────────

  /** El id de la cuenta a la que apunta un código de enlace. */
  async mappedAccount(
    manager: EntityManager,
    storeId: number,
    code: string,
  ): Promise<number> {
    const [row]: Row[] = await manager.query(
      `SELECT account_id::text AS id FROM accounting_account_mappings
        WHERE store_id = $1 AND mapping_code = $2 AND is_active = true`,
      [storeId, code],
    );
    if (!row) {
      throw new BadRequestException(
        `Falta el enlace contable ${code}. Volvé a activar la contabilidad para sembrar los que falten.`,
      );
    }
    return Number(row.id);
  }

  /** true si la tienda ya tiene contabilidad sembrada. */
  async isActive(storeId: number): Promise<boolean> {
    const [row]: Row[] = await this.dataSource.query(
      `SELECT count(*) AS total FROM accounts WHERE store_id = $1`,
      [storeId],
    );
    return Number(row.total) > 0;
  }

  /** El id numérico de una tienda del alcance. */
  async storeId(scope: TenantScope, storeUuid: string): Promise<number> {
    return (await this.storeInfo(scope, storeUuid)).id;
  }

  /**
   * El id y la zona horaria de una tienda del alcance.
   *
   * La zona viaja con el id porque todo el que contabiliza la necesita: una
   * venta de las siete de la tarde en Managua es la una de la madrugada del día
   * siguiente en UTC, y sin convertir cae en el día —y a fin de mes, en el
   * período— equivocado.
   */
  async storeInfo(
    scope: TenantScope,
    storeUuid: string,
  ): Promise<{ id: number; timezone: string }> {
    const [row]: Row[] = await this.dataSource.query(
      `SELECT id::text AS id, coalesce(timezone, 'America/Managua') AS timezone
         FROM stores WHERE uuid = $1 AND id = ANY($2::bigint[])`,
      [storeUuid, scope.effectiveStoreIds],
    );
    if (!row) throw new NotFoundException('Esa tienda no existe.');
    return { id: Number(row.id), timezone: row.timezone as string };
  }

  /**
   * Hoy en la zona de la tienda, `YYYY-MM-DD`.
   *
   * Se pregunta a Postgres y no se calcula restando seis horas: así la respuesta
   * la da la misma base que después compara las fechas, y no hay dos criterios
   * sobre qué día es hoy.
   */
  async todayInStore(
    storeId: number,
    manager?: EntityManager,
  ): Promise<string> {
    const [row]: Row[] = await (manager ?? this.dataSource).query(
      `SELECT (CURRENT_TIMESTAMP AT TIME ZONE
                 coalesce(s.timezone, 'America/Managua'))::date::text AS hoy
         FROM stores s WHERE s.id = $1`,
      [storeId],
    );
    return row.hoy as string;
  }

  /** El asiento de cierre, ya balanceado por quien lo llama. */
  private async writeClosingEntry(
    manager: EntityManager,
    storeId: number,
    periodId: number,
    date: string,
    description: string,
    lines: Array<{ accountId: number; debit: number; credit: number }>,
    userId: number,
  ): Promise<void> {
    const [journal]: Row[] = await manager.query(
      `SELECT id::text AS id FROM accounting_journals
        WHERE store_id = $1 AND code = 'CIE'`,
      [storeId],
    );
    if (!journal) {
      throw new BadRequestException(
        'Falta el diario de cierre. Volvé a activar la contabilidad.',
      );
    }

    const [numbered]: Row[] = await manager.query(
      `SELECT 'CIE-' || lpad((count(*) + 1)::text, 6, '0') AS number
         FROM journal_entries WHERE store_id = $1 AND journal_id = $2`,
      [storeId, Number(journal.id)],
    );

    const [entry]: Row[] = await manager.query(
      `INSERT INTO journal_entries
         (uuid, store_id, accounting_period_id, journal_id, entry_number,
          entry_date, description, status, source_type, source_id,
          posted_by, posted_at, created_by)
       VALUES ($1, $2, $3, $4, $5, $6::date, $7,
               'POSTED'::journal_entry_status, 'PERIOD_CLOSE', $8, $9, now(), $9)
       RETURNING id::text AS id`,
      [
        uuidv4(),
        storeId,
        periodId,
        Number(journal.id),
        numbered.number,
        date,
        description,
        String(periodId),
        userId,
      ],
    );

    let lineNumber = 0;
    for (const line of lines) {
      lineNumber += 1;
      await manager.query(
        `INSERT INTO journal_entry_lines
           (journal_entry_id, account_id, line_number, description,
            debit, credit)
         VALUES ($1, $2, $3, $4, $5::numeric, $6::numeric)`,
        [
          Number(entry.id),
          line.accountId,
          lineNumber,
          description,
          line.debit,
          line.credit,
        ],
      );
    }
  }

  /** El estado que un asiento nuevo debe tener. Se usa desde el motor. */
  static readonly POSTED = JournalEntryStatus.POSTED;
}
