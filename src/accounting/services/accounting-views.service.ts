import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import {
  FetchBankTransactionsArgs,
  FetchJournalArgs,
  FetchLedgerArgs,
  FetchPendingArgs,
  FetchStatementArgs,
  JournalOrder,
} from '../dto/fetch-accounting-views.args';
import {
  AccountingOverview,
  AccountRow,
  BalanceSheet,
  BankTransactionRow,
  BankTransactionsView,
  FinancialAccountRow,
  IncomeStatement,
  JournalEntryRow,
  JournalLineRow,
  JournalView,
  GeneralLedgerRow,
  LedgerView,
  MappingRow,
  PendingSourceRow,
  PeriodRow,
  ReconciliationRow,
  StatementLine,
  TrialBalance,
  TrialBalanceRow,
} from '../models/accounting-views';
import { PENDING_SOURCES, paramsFor } from './pending-sources';

type Row = Record<string, string | null>;

const num = (value: string | null): number => Number(value ?? 0);
const date = (value: string | null): Date | null =>
  value ? new Date(value) : null;

/** Redondea a dos para no arrastrar la basura del punto flotante. */
const money = (value: number): number => Math.round(value * 100) / 100;

/** El porcentaje de cambio entre dos importes. */
const change = (current: number, previous: number): number | null => {
  if (previous === 0) return null;
  return money(((current - previous) / Math.abs(previous)) * 100);
};

/**
 * Las pantallas de contabilidad.
 *
 * SQL plano, como el resto de los módulos. Aquí la razón es más fuerte que en
 * ningún otro: **un estado financiero es una agregación jerárquica sobre cientos
 * de miles de líneas**, y traerlas al proceso para sumarlas en JavaScript
 * costaría segundos y memoria por cada apertura de la pantalla.
 *
 * Dos reglas que se cumplen en todas las consultas de aquí:
 *
 * 1. **Solo cuenta lo `POSTED`.** Un borrador no está en el balance, y meterlo
 *    daría una utilidad que nadie autorizó. Los informes aceptan
 *    `includeDrafts` para poder mirar "qué pasaría si", y en ese caso la
 *    respuesta lo dice.
 *
 * 2. **Todo informe declara si está completo.** `hasPending` viaja con el
 *    estado de resultados y con el balance general, porque presentar una
 *    utilidad con doscientas ventas sin contabilizar y no decirlo es peor que
 *    no presentar nada.
 */
@Injectable()
export class AccountingViewsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ─── El resumen ───────────────────────────────────────────────────────────

  /**
   * El estado de la contabilidad: si está activa, si está al día y si cuadra.
   *
   * Las tres juntas porque ninguna sirve sola: un balance cuadrado con
   * doscientas ventas sin contabilizar cuadra por casualidad.
   */
  async overview(
    scope: TenantScope,
    storeUuid?: string,
  ): Promise<AccountingOverview> {
    const storeId = await this.storeId(scope, storeUuid);

    const [counts]: Row[] = await this.dataSource.query(
      `SELECT count(*)::text AS total FROM accounts WHERE store_id = $1`,
      [storeId],
    );
    const accountCount = Number(counts.total);

    if (accountCount === 0) {
      return {
        isActive: false,
        accountCount: 0,
        periodUuid: null,
        periodName: null,
        periodStatus: null,
        periodStart: null,
        periodEnd: null,
        pendingCount: 0,
        pendingAmount: 0,
        draftCount: 0,
        totalDebit: 0,
        totalCredit: 0,
        outOfBalance: 0,
        unclassifiedAmount: 0,
        unclassifiedCount: 0,
        revenue: 0,
        costOfGoods: 0,
        expenses: 0,
        result: 0,
        cashBalance: 0,
        bankBalance: 0,
        receivable: 0,
        payable: 0,
        inventory: 0,
        taxDue: 0,
      };
    }

    const [period]: Row[] = await this.dataSource.query(
      `SELECT uuid::text AS uuid, name, status,
              start_date::text AS start_date, end_date::text AS end_date
         FROM accounting_periods
        WHERE store_id = $1 AND CURRENT_DATE BETWEEN start_date AND end_date`,
      [storeId],
    );

    // El rango del período en curso, o el mes natural si todavía no existe.
    const from = period?.start_date ?? this.monthStart();
    const to = period?.end_date ?? this.monthEnd();

    const pending = await this.pendingTotals(storeId, from, to);

    const [balance]: Row[] = await this.dataSource.query(
      `SELECT coalesce(sum(l.debit), 0)  AS debit,
              coalesce(sum(l.credit), 0) AS credit,
              count(DISTINCT e.id) FILTER (WHERE e.status = 'DRAFT')::text AS drafts
         FROM journal_entries e
         LEFT JOIN journal_entry_lines l
                ON l.journal_entry_id = e.id AND e.status = 'POSTED'
        WHERE e.store_id = $1`,
      [storeId],
    );

    // Los saldos por enlace: una sola consulta para las siete cifras del
    // encabezado. Siete consultas serían siete viajes para pintar una tarjeta.
    const balances = await this.mappedBalances(storeId, from, to);

    return {
      isActive: true,
      accountCount,
      periodUuid: period?.uuid ?? null,
      periodName: period?.name ?? null,
      periodStatus: period?.status ?? null,
      periodStart: date(period?.start_date ?? null),
      periodEnd: date(period?.end_date ?? null),
      pendingCount: pending.count,
      pendingAmount: pending.amount,
      draftCount: Number(balance.drafts ?? 0),
      totalDebit: money(num(balance.debit)),
      totalCredit: money(num(balance.credit)),
      outOfBalance: money(num(balance.debit) - num(balance.credit)),
      unclassifiedAmount: balances.unclassified,
      unclassifiedCount: balances.unclassifiedCount,
      revenue: balances.revenue,
      costOfGoods: balances.costOfGoods,
      expenses: balances.expenses,
      result: money(
        balances.revenue - balances.costOfGoods - balances.expenses,
      ),
      cashBalance: balances.cash,
      bankBalance: balances.bank,
      receivable: balances.receivable,
      payable: balances.payable,
      inventory: balances.inventory,
      taxDue: balances.taxDue,
    };
  }

  /** Lo que falta contabilizar, por origen. */
  async pending(
    scope: TenantScope,
    args: FetchPendingArgs,
  ): Promise<PendingSourceRow[]> {
    const storeId = await this.storeId(scope, args.storeUuid);
    const from = args.from ?? '1900-01-01';
    const to = args.to ?? this.today();

    const timezone = await this.timezone(storeId);

    const rows: PendingSourceRow[] = [];
    for (const source of PENDING_SOURCES) {
      const [result]: Row[] = await this.dataSource.query(
        source.sql,
        paramsFor(source, storeId, from, to, timezone),
      );
      const count = Number(result.total ?? 0);
      if (count === 0) continue;
      rows.push({
        sourceType: source.type,
        label: source.label,
        count,
        amount: money(num(result.amount)),
        oldestDate: date(result.oldest),
        newestDate: date(result.newest),
      });
    }
    return rows;
  }

  // ─── El libro diario ──────────────────────────────────────────────────────

  async journal(
    scope: TenantScope,
    args: FetchJournalArgs,
  ): Promise<JournalView> {
    const storeId = await this.storeId(scope, args.storeUuid);
    const skip = (args.page - 1) * args.take;

    const params: unknown[] = [
      storeId,
      args.search?.trim() || null,
      args.statuses && args.statuses.length > 0 ? args.statuses : null,
      args.journalCodes && args.journalCodes.length > 0
        ? args.journalCodes
        : null,
      args.accountUuid ?? null,
      args.periodUuid ?? null,
      args.from ?? null,
      args.to ?? null,
      args.sourceTypes && args.sourceTypes.length > 0 ? args.sourceTypes : null,
      args.manualOnly ?? null,
      args.minimumAmount ?? null,
      args.maximumAmount ?? null,
      args.createdByUuid ?? null,
    ];

    // El importe del asiento es la suma de sus cargos —que iguala a la de los
    // abonos—, así que filtrar por importe obliga a tener el total antes del
    // WHERE. De ahí el LATERAL en vez de un HAVING.
    const fromClause = `
      FROM journal_entries e
      JOIN accounting_journals j  ON j.id = e.journal_id
      JOIN accounting_periods p   ON p.id = e.accounting_period_id
      LEFT JOIN users cu          ON cu.id = e.created_by
      LEFT JOIN users pu          ON pu.id = e.posted_by
      LEFT JOIN journal_entries rv ON rv.reversed_entry_id = e.id
      LEFT JOIN LATERAL (
        SELECT coalesce(sum(l.debit), 0) AS amount, count(*) AS lines
          FROM journal_entry_lines l WHERE l.journal_entry_id = e.id
      ) tot ON true`;

    const where = `
        e.store_id = $1
    AND ($2::text IS NULL OR e.entry_number ILIKE '%' || $2 || '%'
                          OR e.description  ILIKE '%' || $2 || '%'
                          OR EXISTS (SELECT 1 FROM journal_entry_lines lx
                                      WHERE lx.journal_entry_id = e.id
                                        AND lx.reference ILIKE '%' || $2 || '%'))
    AND ($3::text[] IS NULL OR e.status::text = ANY($3::text[]))
    AND ($4::text[] IS NULL OR j.code = ANY($4::text[]))
    AND ($5::uuid IS NULL OR EXISTS (
          SELECT 1 FROM journal_entry_lines la
            JOIN accounts a ON a.id = la.account_id
           WHERE la.journal_entry_id = e.id AND a.uuid = $5::uuid))
    AND ($6::uuid IS NULL OR p.uuid = $6::uuid)
    AND ($7::date IS NULL OR e.entry_date >= $7::date)
    AND ($8::date IS NULL OR e.entry_date <= $8::date)
    AND ($9::text[] IS NULL OR e.source_type = ANY($9::text[]))
    AND ($10::boolean IS NULL OR ($10 = true AND e.source_id IS NULL)
                              OR ($10 = false AND e.source_id IS NOT NULL))
    AND ($11::numeric IS NULL OR tot.amount >= $11::numeric)
    AND ($12::numeric IS NULL OR tot.amount <= $12::numeric)
    AND ($13::uuid IS NULL OR cu.uuid = $13::uuid)`;

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT e.uuid::text AS uuid, e.entry_number, e.entry_date::text AS entry_date,
             e.description, e.status, j.code AS journal_code, j.name AS journal_name,
             p.name AS period_name, p.status AS period_status,
             tot.amount, tot.lines::text AS lines,
             e.source_type, e.source_id,
             (e.source_id IS NULL) AS is_manual,
             NULLIF(btrim(concat_ws(' ', cu.firstname, cu.lastname)), '') AS created_by_name,
             NULLIF(btrim(concat_ws(' ', pu.firstname, pu.lastname)), '') AS posted_by_name,
             e.created_at, e.posted_at,
             rv.entry_number AS reversal_number
      ${fromClause}
       WHERE ${where}
       ORDER BY ${this.journalOrder(args.order)}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}
      `,
      [...params, args.take, skip],
    );

    const [totals]: Row[] = await this.dataSource.query(
      `
      SELECT count(*)::text AS total,
             coalesce(sum(tot.amount), 0) AS debit,
             count(*) FILTER (WHERE e.status = 'DRAFT')::text AS drafts
      ${fromClause}
       WHERE ${where}
      `,
      params,
    );

    const total = Number(totals.total);
    return {
      data: rows.map((row) => this.toEntryRow(row, null)),
      total,
      currentPage: args.page,
      lastPage: Math.ceil(total / args.take) || 1,
      filteredDebit: money(num(totals.debit)),
      // Cuadra por construcción: cada asiento se escribió con cargos iguales a
      // abonos. Viene igual para que la pantalla lo pueda enseñar y comprobar.
      filteredCredit: money(num(totals.debit)),
      draftCount: Number(totals.drafts ?? 0),
    };
  }

  /** Un asiento con sus líneas. */
  async entry(scope: TenantScope, uuid: string): Promise<JournalEntryRow> {
    const [row]: Row[] = await this.dataSource.query(
      `
      SELECT e.uuid::text AS uuid, e.entry_number, e.entry_date::text AS entry_date,
             e.description, e.status, j.code AS journal_code, j.name AS journal_name,
             p.name AS period_name, p.status AS period_status,
             coalesce(tot.amount, 0) AS amount, coalesce(tot.lines, 0)::text AS lines,
             e.source_type, e.source_id,
             (e.source_id IS NULL) AS is_manual,
             NULLIF(btrim(concat_ws(' ', cu.firstname, cu.lastname)), '') AS created_by_name,
             NULLIF(btrim(concat_ws(' ', pu.firstname, pu.lastname)), '') AS posted_by_name,
             e.created_at, e.posted_at,
             rv.entry_number AS reversal_number
        FROM journal_entries e
        JOIN accounting_journals j   ON j.id = e.journal_id
        JOIN accounting_periods p    ON p.id = e.accounting_period_id
        LEFT JOIN users cu           ON cu.id = e.created_by
        LEFT JOIN users pu           ON pu.id = e.posted_by
        LEFT JOIN journal_entries rv ON rv.reversed_entry_id = e.id
        LEFT JOIN LATERAL (
          SELECT coalesce(sum(l.debit), 0) AS amount, count(*) AS lines
            FROM journal_entry_lines l WHERE l.journal_entry_id = e.id
        ) tot ON true
       WHERE e.uuid = $1 AND e.store_id = ANY($2::bigint[])
      `,
      [uuid, scope.effectiveStoreIds],
    );
    if (!row) throw new NotFoundException('Ese asiento no existe.');

    const lines: Row[] = await this.dataSource.query(
      `
      SELECT l.line_number::text AS line_number, a.uuid::text AS account_uuid,
             a.code AS account_code, a.name AS account_name,
             l.description, l.debit, l.credit, l.reference,
             coalesce(
               NULLIF(cus.business_name, ''),
               NULLIF(btrim(concat_ws(' ', cus.firstname, cus.lastname)), ''),
               NULLIF(sup.business_name, ''),
               NULLIF(btrim(concat_ws(' ', emp.firstname, emp.lastname)), '')
             ) AS party_name,
             CASE WHEN l.customer_id IS NOT NULL THEN 'CUSTOMER'
                  WHEN l.supplier_id IS NOT NULL THEN 'SUPPLIER'
                  WHEN l.employee_id IS NOT NULL THEN 'EMPLOYEE' END AS party_kind
        FROM journal_entry_lines l
        JOIN accounts a          ON a.id = l.account_id
        LEFT JOIN customers cus  ON cus.id = l.customer_id
        LEFT JOIN suppliers sup  ON sup.id = l.supplier_id
        LEFT JOIN employees emp  ON emp.id = l.employee_id
       WHERE l.journal_entry_id = (SELECT id FROM journal_entries WHERE uuid = $1)
       ORDER BY l.line_number
      `,
      [uuid],
    );

    return this.toEntryRow(
      row,
      lines.map((line): JournalLineRow => ({
        lineNumber: Number(line.line_number),
        accountUuid: line.account_uuid as string,
        accountCode: line.account_code as string,
        accountName: line.account_name as string,
        description: line.description,
        debit: money(num(line.debit)),
        credit: money(num(line.credit)),
        reference: line.reference,
        partyName: line.party_name,
        partyKind: line.party_kind,
      })),
    );
  }

  // ─── El libro mayor ───────────────────────────────────────────────────────

  /**
   * El mayor de una cuenta, con el saldo corriendo.
   *
   * El saldo acumulado se calcula con una ventana en SQL y no sumando en el
   * cliente: la primera página tiene que arrancar del saldo que había al
   * empezar el rango, y eso solo lo sabe quien ve todas las líneas.
   */
  async ledger(scope: TenantScope, args: FetchLedgerArgs): Promise<LedgerView> {
    const storeId = await this.storeId(scope, args.storeUuid);
    const skip = (args.page - 1) * args.take;
    const statuses = args.includeDrafts ? ['POSTED', 'DRAFT'] : ['POSTED'];

    const [account]: Row[] = await this.dataSource.query(
      `SELECT id::text AS id, uuid::text AS uuid, code, name,
              account_type, normal_balance
         FROM accounts WHERE uuid = $1 AND store_id = $2`,
      [args.accountUuid, storeId],
    );
    if (!account) throw new NotFoundException('Esa cuenta no existe.');

    // El signo: en una cuenta de saldo deudor el cargo suma; en una acreedora,
    // resta. Se resuelve una vez y se usa en las tres consultas.
    const sign = account.normal_balance === 'DEBIT' ? 1 : -1;

    const [opening]: Row[] = await this.dataSource.query(
      `SELECT coalesce(sum(l.debit - l.credit), 0) AS neto
         FROM journal_entry_lines l
         JOIN journal_entries e ON e.id = l.journal_entry_id
        WHERE l.account_id = $1
          AND e.status::text = ANY($2::text[])
          AND e.entry_date < $3::date`,
      [Number(account.id), statuses, args.from],
    );
    const openingBalance = money(num(opening.neto) * sign);

    const rows: Row[] = await this.dataSource.query(
      `
      WITH movimientos AS (
        SELECT e.uuid::text AS entry_uuid, e.entry_number,
               e.entry_date::text AS entry_date, e.description, e.status,
               j.code AS journal_code, l.debit, l.credit, l.reference,
               -- Se sacan las claves de la ventana para poder ordenar el
               -- resultado igual que ella. Ordenar por el numero de asiento era
               -- ordenar alfabeticamente entre diarios --CAJ antes que VEN--, y
               -- entonces el saldo corriente de la ultima fila no era el saldo
               -- de cierre: era el de un movimiento del medio.
               e.id AS entry_id, l.line_number,
               coalesce(
                 NULLIF(cus.business_name, ''),
                 NULLIF(btrim(concat_ws(' ', cus.firstname, cus.lastname)), ''),
                 NULLIF(sup.business_name, '')
               ) AS party_name,
               sum((l.debit - l.credit) * $6::int) OVER (
                 ORDER BY e.entry_date, e.id, l.line_number
                 ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
               ) AS acumulado
          FROM journal_entry_lines l
          JOIN journal_entries e      ON e.id = l.journal_entry_id
          JOIN accounting_journals j  ON j.id = e.journal_id
          LEFT JOIN customers cus     ON cus.id = l.customer_id
          LEFT JOIN suppliers sup     ON sup.id = l.supplier_id
         WHERE l.account_id = $1
           AND e.status::text = ANY($2::text[])
           AND e.entry_date BETWEEN $3::date AND $4::date
      )
      SELECT *, ($5::numeric + acumulado) AS running
        FROM movimientos
       ORDER BY entry_date, entry_id, line_number
       LIMIT $7 OFFSET $8
      `,
      [
        Number(account.id),
        statuses,
        args.from,
        args.to,
        openingBalance,
        sign,
        args.take,
        skip,
      ],
    );

    const [totals]: Row[] = await this.dataSource.query(
      `SELECT count(*)::text AS total,
              coalesce(sum(l.debit), 0)  AS debit,
              coalesce(sum(l.credit), 0) AS credit
         FROM journal_entry_lines l
         JOIN journal_entries e ON e.id = l.journal_entry_id
        WHERE l.account_id = $1
          AND e.status::text = ANY($2::text[])
          AND e.entry_date BETWEEN $3::date AND $4::date`,
      [Number(account.id), statuses, args.from, args.to],
    );

    const totalDebit = money(num(totals.debit));
    const totalCredit = money(num(totals.credit));
    const total = Number(totals.total);

    return {
      accountUuid: account.uuid as string,
      accountCode: account.code as string,
      accountName: account.name as string,
      accountType: account.account_type as string,
      normalBalance: account.normal_balance as string,
      openingBalance,
      totalDebit,
      totalCredit,
      closingBalance: money(openingBalance + (totalDebit - totalCredit) * sign),
      data: rows.map((row): GeneralLedgerRow => ({
        entryUuid: row.entry_uuid as string,
        entryNumber: row.entry_number as string,
        entryDate: new Date(row.entry_date as string),
        description: row.description,
        journalCode: row.journal_code as string,
        status: row.status as string,
        debit: money(num(row.debit)),
        credit: money(num(row.credit)),
        runningBalance: money(num(row.running)),
        reference: row.reference,
        partyName: row.party_name,
      })),
      total,
      currentPage: args.page,
      lastPage: Math.ceil(total / args.take) || 1,
    };
  }

  // ─── El balance de comprobación ───────────────────────────────────────────

  async trialBalance(
    scope: TenantScope,
    args: FetchStatementArgs,
  ): Promise<TrialBalance> {
    const storeId = await this.storeId(scope, args.storeUuid);
    const statuses = args.includeDrafts ? ['POSTED', 'DRAFT'] : ['POSTED'];

    const rows: Row[] = await this.dataSource.query(
      `
      WITH RECURSIVE arbol AS (
        SELECT a.id, a.uuid, a.code, a.name, a.account_type, a.normal_balance,
               a.is_control_account, a.parent_id, 0 AS depth
          FROM accounts a
         WHERE a.store_id = $1 AND a.parent_id IS NULL
        UNION ALL
        SELECT a.id, a.uuid, a.code, a.name, a.account_type, a.normal_balance,
               a.is_control_account, a.parent_id, t.depth + 1
          FROM accounts a JOIN arbol t ON t.id = a.parent_id
         WHERE a.store_id = $1
      ),
      -- El saldo de una cuenta de control es el de sus hijas: un total que no
      -- suma lo de abajo es un total que miente.
      saldos AS (
        SELECT l.account_id,
               coalesce(sum(CASE WHEN e.entry_date < $2::date
                                 THEN l.debit - l.credit END), 0) AS apertura,
               coalesce(sum(CASE WHEN e.entry_date BETWEEN $2::date AND $3::date
                                 THEN l.debit END), 0) AS debito,
               coalesce(sum(CASE WHEN e.entry_date BETWEEN $2::date AND $3::date
                                 THEN l.credit END), 0) AS credito
          FROM journal_entry_lines l
          JOIN journal_entries e ON e.id = l.journal_entry_id
         WHERE e.store_id = $1
           AND e.status::text = ANY($4::text[])
           AND e.entry_date <= $3::date
         GROUP BY l.account_id
      )
      SELECT t.uuid::text AS uuid, t.code, t.name, t.account_type,
             t.normal_balance, t.depth::text AS depth,
             t.is_control_account,
             coalesce(propio.apertura, 0) + coalesce(hijas.apertura, 0) AS apertura,
             coalesce(propio.debito, 0)   + coalesce(hijas.debito, 0)   AS debito,
             coalesce(propio.credito, 0)  + coalesce(hijas.credito, 0)  AS credito
        FROM arbol t
        LEFT JOIN saldos propio ON propio.account_id = t.id
        LEFT JOIN LATERAL (
          SELECT sum(s.apertura) AS apertura, sum(s.debito) AS debito,
                 sum(s.credito) AS credito
            FROM saldos s
           WHERE s.account_id IN (
             WITH RECURSIVE bajo AS (
               SELECT id FROM accounts WHERE parent_id = t.id
               UNION ALL
               SELECT a.id FROM accounts a JOIN bajo b ON b.id = a.parent_id
             ) SELECT id FROM bajo
           )
        ) hijas ON true
       WHERE $5::boolean = true
          OR coalesce(propio.debito, 0) <> 0 OR coalesce(propio.credito, 0) <> 0
          OR coalesce(propio.apertura, 0) <> 0
          OR coalesce(hijas.debito, 0) <> 0 OR coalesce(hijas.credito, 0) <> 0
          OR coalesce(hijas.apertura, 0) <> 0
       ORDER BY t.code
      `,
      [storeId, args.from, args.to, statuses, args.includeEmpty ?? false],
    );

    let totalDebit = 0;
    let totalCredit = 0;
    let totalDebitBalance = 0;
    let totalCreditBalance = 0;

    const mapped = rows.map((row): TrialBalanceRow => {
      const sign = row.normal_balance === 'DEBIT' ? 1 : -1;
      const debit = money(num(row.debito));
      const credit = money(num(row.credito));
      const opening = money(num(row.apertura) * sign);
      const isControl = Boolean(row.is_control_account);

      // Los totales solo suman las cuentas de detalle: sumar también las de
      // control contaría cada importe dos veces y el balance "no cuadraría"
      // aunque estuviera perfecto.
      if (!isControl) {
        totalDebit += debit;
        totalCredit += credit;
        // El saldo final va a su columna según el lado en el que quedó, no
        // según la naturaleza de la cuenta: una cuenta de activo con saldo
        // acreedor —caja en descubierto— va al haber, y es justo la anomalía
        // que un contador busca en esta pantalla.
        const closing = opening + (debit - credit) * sign;
        const signed = sign === 1 ? closing : -closing;
        if (signed >= 0) totalDebitBalance += signed;
        else totalCreditBalance += -signed;
      }

      return {
        accountUuid: row.uuid as string,
        accountCode: row.code as string,
        accountName: row.name as string,
        accountType: row.account_type as string,
        normalBalance: row.normal_balance as string,
        depth: Number(row.depth),
        isControl,
        openingBalance: opening,
        debit,
        credit,
        balance: money(opening + (debit - credit) * sign),
      };
    });

    const difference = money(totalDebit - totalCredit);
    return {
      rows: mapped,
      totalDebit: money(totalDebit),
      totalCredit: money(totalCredit),
      totalDebitBalance: money(totalDebitBalance),
      totalCreditBalance: money(totalCreditBalance),
      balanceDifference: money(totalDebitBalance - totalCreditBalance),
      difference,
      isBalanced:
        Math.abs(difference) < 0.005 &&
        Math.abs(totalDebitBalance - totalCreditBalance) < 0.005,
      accountCount: mapped.filter((row) => !row.isControl).length,
    };
  }

  // ─── El estado de resultados ──────────────────────────────────────────────

  async incomeStatement(
    scope: TenantScope,
    args: FetchStatementArgs,
  ): Promise<IncomeStatement> {
    const storeId = await this.storeId(scope, args.storeUuid);
    const statuses = args.includeDrafts ? ['POSTED', 'DRAFT'] : ['POSTED'];
    const compare = args.compare ?? true;

    const previous = this.previousRange(args.from, args.to);

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT a.uuid::text AS uuid, a.code, a.name, a.account_type,
             a.normal_balance,
             coalesce(sum(CASE WHEN e.entry_date BETWEEN $2::date AND $3::date
                          THEN l.credit - l.debit END), 0) AS actual,
             coalesce(sum(CASE WHEN $6::boolean
                                AND e.entry_date BETWEEN $4::date AND $5::date
                          THEN l.credit - l.debit END), 0) AS anterior
        FROM journal_entry_lines l
        JOIN journal_entries e ON e.id = l.journal_entry_id
        JOIN accounts a        ON a.id = l.account_id
       WHERE e.store_id = $1
         AND e.status::text = ANY($7::text[])
         AND a.account_type IN ('REVENUE', 'EXPENSE')
         AND (e.entry_date BETWEEN $2::date AND $3::date
              OR ($6::boolean AND e.entry_date BETWEEN $4::date AND $5::date))
       GROUP BY a.uuid, a.code, a.name, a.account_type, a.normal_balance
      HAVING sum(l.debit) <> 0 OR sum(l.credit) <> 0
       ORDER BY a.code
      `,
      [
        storeId,
        args.from,
        args.to,
        previous.from,
        previous.to,
        compare,
        statuses,
      ],
    );

    // El signo se normaliza aquí y una sola vez: `credit - debit` es positivo
    // para un ingreso y negativo para un gasto, y arrastrar ese signo por toda
    // la función es lo que produce una utilidad con el signo al revés.
    let revenue = 0;
    let returns = 0;
    let costOfGoods = 0;
    let operating = 0;
    let otherIncome = 0;
    let previousResult = 0;

    const revenueLines: StatementLine[] = [];
    const costLines: StatementLine[] = [];
    const expenseLines: StatementLine[] = [];

    for (const row of rows) {
      const current = money(num(row.actual));
      const before = compare ? money(num(row.anterior)) : null;
      const code = row.code as string;
      const isRevenue = row.account_type === 'REVENUE';
      // Un gasto es positivo cuando se presenta, aunque su neto sea negativo.
      const amount = isRevenue ? current : -current;
      const previousAmount =
        before === null ? null : isRevenue ? before : -before;

      previousResult += before ?? 0;

      const line: StatementLine = {
        accountUuid: row.uuid,
        accountCode: code,
        label: `${code} ${row.name as string}`,
        amount,
        previousAmount,
        change: previousAmount === null ? null : change(amount, previousAmount),
        shareOfRevenue: null,
        isTotal: false,
      };

      if (isRevenue) {
        // Las devoluciones son una cuenta de ingreso de saldo deudor: su neto
        // sale negativo y se presenta aparte, restando.
        if (row.normal_balance === 'DEBIT') {
          returns += -current;
          line.amount = -current;
          revenueLines.push(line);
        } else if (code === '4104' || code === '4103') {
          otherIncome += current;
          revenueLines.push(line);
        } else {
          revenue += current;
          revenueLines.push(line);
        }
        continue;
      }

      // Los costos y los gastos se separan por el rubro: el margen bruto solo
      // significa algo si el costo de la mercadería no está mezclado con el
      // alquiler.
      if (code.startsWith('51')) {
        costOfGoods += amount;
        costLines.push(line);
      } else {
        operating += amount;
        expenseLines.push(line);
      }
    }

    const netRevenue = money(revenue - returns);
    const grossProfit = money(netRevenue - costOfGoods);
    const netResult = money(grossProfit + otherIncome - operating);

    const withShare = (lines: StatementLine[]): StatementLine[] =>
      lines.map((line) => ({
        ...line,
        shareOfRevenue:
          netRevenue === 0 ? null : money((line.amount / netRevenue) * 100),
      }));

    const pending = await this.pendingTotals(storeId, args.from, args.to);

    return {
      from: new Date(args.from),
      to: new Date(args.to),
      revenue: money(revenue),
      returns: money(returns),
      netRevenue,
      costOfGoods: money(costOfGoods),
      grossProfit,
      grossMargin:
        netRevenue === 0 ? null : money((grossProfit / netRevenue) * 100),
      operatingExpenses: money(operating),
      otherIncome: money(otherIncome),
      netResult,
      netMargin:
        netRevenue === 0 ? null : money((netResult / netRevenue) * 100),
      previousNetResult: compare ? money(previousResult) : null,
      resultChange: compare ? change(netResult, money(previousResult)) : null,
      revenueLines: withShare(revenueLines),
      costLines: withShare(costLines),
      expenseLines: withShare(expenseLines),
      hasPending: pending.count > 0,
      pendingCount: pending.count,
    };
  }

  // ─── El balance general ───────────────────────────────────────────────────

  async balanceSheet(
    scope: TenantScope,
    args: FetchStatementArgs,
  ): Promise<BalanceSheet> {
    const storeId = await this.storeId(scope, args.storeUuid);
    const statuses = args.includeDrafts ? ['POSTED', 'DRAFT'] : ['POSTED'];

    // Un balance general es a una fecha, no de un rango: los saldos son
    // acumulados desde el principio de la historia hasta el corte.
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT a.uuid::text AS uuid, a.code, a.name, a.account_type,
             a.normal_balance,
             coalesce(sum(l.debit - l.credit), 0) AS neto
        FROM journal_entry_lines l
        JOIN journal_entries e ON e.id = l.journal_entry_id
        JOIN accounts a        ON a.id = l.account_id
       WHERE e.store_id = $1
         AND e.status::text = ANY($3::text[])
         AND e.entry_date <= $2::date
       GROUP BY a.uuid, a.code, a.name, a.account_type, a.normal_balance
      HAVING sum(l.debit - l.credit) <> 0
       ORDER BY a.code
      `,
      [storeId, args.to, statuses],
    );

    let assets = 0;
    let liabilities = 0;
    let equity = 0;
    let periodResult = 0;

    const assetLines: StatementLine[] = [];
    const liabilityLines: StatementLine[] = [];
    const equityLines: StatementLine[] = [];

    for (const row of rows) {
      const net = num(row.neto);
      const type = row.account_type as string;
      const code = row.code as string;
      const label = `${code} ${row.name as string}`;

      // El signo natural: en activo el saldo es cargos menos abonos; en pasivo
      // y patrimonio es al revés.
      if (type === 'ASSET') {
        const amount = money(net);
        assets += amount;
        assetLines.push(this.plainLine(row.uuid, code, label, amount));
        continue;
      }
      if (type === 'LIABILITY') {
        const amount = money(-net);
        liabilities += amount;
        liabilityLines.push(this.plainLine(row.uuid, code, label, amount));
        continue;
      }
      if (type === 'EQUITY') {
        const amount = money(-net);
        equity += amount;
        equityLines.push(this.plainLine(row.uuid, code, label, amount));
        continue;
      }
      // Ingresos y gastos que todavía no se cerraron: son el resultado del
      // período, y suman al patrimonio. Sin ellos, el balance nunca cuadraría
      // hasta el cierre, y no cuadrar es exactamente lo que no puede pasar.
      periodResult += money(-net);
    }

    if (Math.abs(periodResult) >= 0.005) {
      equityLines.push({
        accountUuid: null,
        accountCode: null,
        label: 'Resultado del período sin cerrar',
        amount: money(periodResult),
        previousAmount: null,
        change: null,
        shareOfRevenue: null,
        isTotal: true,
      });
    }

    const totalEquity = money(equity + periodResult);
    const difference = money(assets - liabilities - totalEquity);
    const pending = await this.pendingTotals(storeId, '1900-01-01', args.to);

    return {
      asOf: new Date(args.to),
      assets: money(assets),
      liabilities: money(liabilities),
      equity: totalEquity,
      periodResult: money(periodResult),
      difference,
      isBalanced: Math.abs(difference) < 0.005,
      assetLines,
      liabilityLines,
      equityLines,
      hasPending: pending.count > 0,
      pendingCount: pending.count,
    };
  }

  // ─── El plan de cuentas, los enlaces y los períodos ───────────────────────

  async accounts(
    scope: TenantScope,
    storeUuid: string | undefined,
    search?: string,
    includeInactive?: boolean,
  ): Promise<AccountRow[]> {
    const storeId = await this.storeId(scope, storeUuid);

    const rows: Row[] = await this.dataSource.query(
      `
      WITH RECURSIVE arbol AS (
        SELECT a.id, a.uuid, a.code, a.name, a.account_type, a.normal_balance,
               a.description, a.parent_id, a.is_system, a.is_control_account,
               a.allow_manual_entries, a.is_active, 0 AS depth
          FROM accounts a WHERE a.store_id = $1 AND a.parent_id IS NULL
        UNION ALL
        SELECT a.id, a.uuid, a.code, a.name, a.account_type, a.normal_balance,
               a.description, a.parent_id, a.is_system, a.is_control_account,
               a.allow_manual_entries, a.is_active, t.depth + 1
          FROM accounts a JOIN arbol t ON t.id = a.parent_id
         WHERE a.store_id = $1
      )
      SELECT t.uuid::text AS uuid, t.code, t.name, t.account_type,
             t.normal_balance, t.description, t.depth::text AS depth,
             t.is_system, t.is_control_account, t.allow_manual_entries,
             t.is_active, madre.code AS parent_code,
             coalesce(saldo.neto, 0) AS neto,
             coalesce(saldo.movimientos, 0)::text AS movimientos,
             coalesce(enlaces.codigos, ARRAY[]::text[]) AS mapping_codes
        FROM arbol t
        LEFT JOIN accounts madre ON madre.id = t.parent_id
        LEFT JOIN LATERAL (
          SELECT sum(l.debit - l.credit) AS neto, count(*) AS movimientos
            FROM journal_entry_lines l
            JOIN journal_entries e ON e.id = l.journal_entry_id
           WHERE l.account_id = t.id AND e.status = 'POSTED'
        ) saldo ON true
        LEFT JOIN LATERAL (
          SELECT array_agg(m.mapping_code ORDER BY m.mapping_code) AS codigos
            FROM accounting_account_mappings m
           WHERE m.account_id = t.id AND m.is_active = true
        ) enlaces ON true
       WHERE ($3::boolean = true OR t.is_active = true)
         AND ($2::text IS NULL OR t.code ILIKE '%' || $2 || '%'
                               OR t.name ILIKE '%' || $2 || '%')
       ORDER BY t.code
      `,
      [storeId, search?.trim() || null, includeInactive ?? false],
    );

    return rows.map((row): AccountRow => {
      const sign = row.normal_balance === 'DEBIT' ? 1 : -1;
      return {
        uuid: row.uuid as string,
        code: row.code as string,
        name: row.name as string,
        accountType: row.account_type as string,
        normalBalance: row.normal_balance as string,
        description: row.description,
        parentCode: row.parent_code,
        depth: Number(row.depth),
        isSystem: Boolean(row.is_system),
        isControl: Boolean(row.is_control_account),
        allowManualEntries: Boolean(row.allow_manual_entries),
        isActive: Boolean(row.is_active),
        balance: money(num(row.neto) * sign),
        entryCount: Number(row.movimientos),
        mappingCodes: (row.mapping_codes as unknown as string[]) ?? [],
      };
    });
  }

  async mappings(
    scope: TenantScope,
    storeUuid?: string,
  ): Promise<MappingRow[]> {
    const storeId = await this.storeId(scope, storeUuid);
    const rows: Row[] = await this.dataSource.query(
      `SELECT m.uuid::text AS uuid, m.mapping_code, m.description, m.is_active,
              a.uuid::text AS account_uuid, a.code AS account_code,
              a.name AS account_name
         FROM accounting_account_mappings m
         JOIN accounts a ON a.id = m.account_id
        WHERE m.store_id = $1
        ORDER BY m.mapping_code`,
      [storeId],
    );
    return rows.map((row) => ({
      uuid: row.uuid as string,
      mappingCode: row.mapping_code as string,
      description: row.description,
      accountUuid: row.account_uuid as string,
      accountCode: row.account_code as string,
      accountName: row.account_name as string,
      isActive: Boolean(row.is_active),
    }));
  }

  async periods(scope: TenantScope, storeUuid?: string): Promise<PeriodRow[]> {
    const storeId = await this.storeId(scope, storeUuid);
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT p.uuid::text AS uuid, p.name, p.start_date::text AS start_date,
             p.end_date::text AS end_date, p.status, p.closed_at,
             NULLIF(btrim(concat_ws(' ', u.firstname, u.lastname)), '') AS closed_by_name,
             (CURRENT_DATE BETWEEN p.start_date AND p.end_date) AS is_current,
             coalesce(agg.total, 0)::text  AS total,
             coalesce(agg.drafts, 0)::text AS drafts,
             coalesce(agg.debito, 0)       AS debito,
             coalesce(agg.resultado, 0)    AS resultado
        FROM accounting_periods p
        LEFT JOIN users u ON u.id = p.closed_by
        LEFT JOIN LATERAL (
          SELECT count(DISTINCT e.id) AS total,
                 count(DISTINCT e.id) FILTER (WHERE e.status = 'DRAFT') AS drafts,
                 sum(l.debit) FILTER (WHERE e.status = 'POSTED') AS debito,
                 sum(CASE WHEN a.account_type IN ('REVENUE', 'EXPENSE')
                               AND e.status = 'POSTED'
                          THEN l.credit - l.debit END) AS resultado
            FROM journal_entries e
            LEFT JOIN journal_entry_lines l ON l.journal_entry_id = e.id
            LEFT JOIN accounts a            ON a.id = l.account_id
           WHERE e.accounting_period_id = p.id
        ) agg ON true
       WHERE p.store_id = $1
       ORDER BY p.start_date DESC
      `,
      [storeId],
    );

    return rows.map((row): PeriodRow => {
      const status = row.status as string;
      const drafts = Number(row.drafts);
      const actions: string[] = [];
      if (status === 'OPEN')
        actions.push(drafts > 0 ? 'REVIEW_DRAFTS' : 'CLOSE');
      if (status === 'CLOSED') actions.push('REOPEN', 'LOCK');
      return {
        uuid: row.uuid as string,
        name: row.name as string,
        startDate: new Date(row.start_date as string),
        endDate: new Date(row.end_date as string),
        status,
        entryCount: Number(row.total),
        draftCount: drafts,
        totalDebit: money(num(row.debito)),
        result: money(num(row.resultado)),
        closedAt: date(row.closed_at),
        closedByName: row.closed_by_name,
        isCurrent: Boolean(row.is_current),
        allowedActions: actions,
      };
    });
  }

  // ─── Cuentas financieras, banco y conciliación ────────────────────────────

  async financialAccounts(
    scope: TenantScope,
    storeUuid?: string,
  ): Promise<FinancialAccountRow[]> {
    const storeId = await this.storeId(scope, storeUuid);
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT fa.uuid::text AS uuid, fa.name, fa.type, fa.currency_code,
             fa.account_number, fa.bank_name, fa.opening_balance,
             fa.current_balance, fa.is_active,
             b.name AS branch_name, ac.code AS accounting_code,
             coalesce(pend.total, 0)::text AS pending_count,
             coalesce(pend.monto, 0)       AS pending_amount,
             ult.ultimo::text              AS last_movement,
             abierta.uuid::text            AS open_reconciliation,
             cerrada.hasta::text           AS last_reconciled
        FROM financial_accounts fa
        LEFT JOIN store_branches b ON b.id = fa.store_branch_id
        LEFT JOIN accounts ac      ON ac.id = fa.accounting_account_id
        LEFT JOIN LATERAL (
          SELECT count(*) AS total, sum(bt.amount) AS monto
            FROM bank_transactions bt
           WHERE bt.financial_account_id = fa.id AND bt.reconciled = false
        ) pend ON true
        LEFT JOIN LATERAL (
          SELECT max(bt.transaction_date) AS ultimo
            FROM bank_transactions bt WHERE bt.financial_account_id = fa.id
        ) ult ON true
        LEFT JOIN LATERAL (
          SELECT br.uuid FROM bank_reconciliations br
           WHERE br.financial_account_id = fa.id
             AND br.status IN ('DRAFT', 'IN_PROGRESS')
           ORDER BY br.id DESC LIMIT 1
        ) abierta ON true
        LEFT JOIN LATERAL (
          SELECT max(br.statement_end_date) AS hasta
            FROM bank_reconciliations br
           WHERE br.financial_account_id = fa.id AND br.status = 'COMPLETED'
        ) cerrada ON true
       WHERE fa.store_id = $1
       ORDER BY fa.is_active DESC, fa.name
      `,
      [storeId],
    );

    return rows.map((row) => ({
      uuid: row.uuid as string,
      name: row.name as string,
      type: row.type as string,
      currencyCode: row.currency_code as string,
      accountNumber: row.account_number,
      bankName: row.bank_name,
      branchName: row.branch_name,
      accountingAccountCode: row.accounting_code,
      openingBalance: money(num(row.opening_balance)),
      currentBalance: money(num(row.current_balance)),
      isActive: Boolean(row.is_active),
      pendingCount: Number(row.pending_count),
      pendingAmount: money(num(row.pending_amount)),
      lastMovementDate: date(row.last_movement),
      openReconciliationUuid: row.open_reconciliation,
      lastReconciledUntil: date(row.last_reconciled),
    }));
  }

  async bankTransactions(
    scope: TenantScope,
    args: FetchBankTransactionsArgs,
  ): Promise<BankTransactionsView> {
    const storeId = await this.storeId(scope, args.storeUuid);
    const skip = (args.page - 1) * args.take;

    const params: unknown[] = [
      storeId,
      args.financialAccountUuid ?? null,
      args.types && args.types.length > 0 ? args.types : null,
      args.from ?? null,
      args.to ?? null,
      args.pendingOnly ?? null,
      args.search?.trim() || null,
      args.minimumAmount ?? null,
    ];

    const fromClause = `
      FROM bank_transactions bt
      JOIN financial_accounts fa   ON fa.id = bt.financial_account_id
      LEFT JOIN users u            ON u.id = bt.created_by
      LEFT JOIN journal_entries je ON je.id = bt.journal_entry_id`;

    const where = `
        fa.store_id = $1
    AND ($2::uuid IS NULL OR fa.uuid = $2::uuid)
    AND ($3::text[] IS NULL OR bt.type::text = ANY($3::text[]))
    AND ($4::date IS NULL OR bt.transaction_date >= $4::date)
    AND ($5::date IS NULL OR bt.transaction_date <= $5::date)
    AND ($6::boolean IS NULL OR $6 = false OR bt.reconciled = false)
    AND ($7::text IS NULL OR bt.reference ILIKE '%' || $7 || '%'
                          OR bt.description ILIKE '%' || $7 || '%')
    AND ($8::numeric IS NULL OR bt.amount >= $8::numeric)`;

    const rows: Row[] = await this.dataSource.query(
      `
      SELECT bt.uuid::text AS uuid, bt.transaction_date::text AS transaction_date,
             bt.type, bt.amount, bt.reference, bt.description, bt.reconciled,
             bt.reconciled_at, fa.name AS account_name,
             NULLIF(btrim(concat_ws(' ', u.firstname, u.lastname)), '') AS created_by_name,
             je.entry_number
      ${fromClause}
       WHERE ${where}
       ORDER BY bt.transaction_date DESC, bt.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}
      `,
      [...params, args.take, skip],
    );

    const [totals]: Row[] = await this.dataSource.query(
      `
      SELECT count(*)::text AS total,
             coalesce(sum(bt.amount) FILTER (
               WHERE bt.type IN ('DEPOSIT', 'INTEREST', 'TRANSFER_IN')), 0) AS entradas,
             coalesce(sum(bt.amount) FILTER (
               WHERE bt.type NOT IN ('DEPOSIT', 'INTEREST', 'TRANSFER_IN')), 0) AS salidas,
             count(*) FILTER (WHERE bt.reconciled = false)::text AS pendientes
      ${fromClause}
       WHERE ${where}
      `,
      params,
    );

    const total = Number(totals.total);
    return {
      data: rows.map((row): BankTransactionRow => {
        const amount = money(num(row.amount));
        const adds = ['DEPOSIT', 'INTEREST', 'TRANSFER_IN'].includes(
          row.type as string,
        );
        return {
          uuid: row.uuid as string,
          transactionDate: new Date(row.transaction_date as string),
          type: row.type as string,
          amount,
          signedAmount: adds ? amount : -amount,
          reference: row.reference,
          description: row.description,
          reconciled: Boolean(row.reconciled),
          reconciledAt: date(row.reconciled_at),
          accountName: row.account_name as string,
          createdByName: row.created_by_name,
          journalEntryNumber: row.entry_number,
        };
      }),
      total,
      currentPage: args.page,
      lastPage: Math.ceil(total / args.take) || 1,
      filteredIn: money(num(totals.entradas)),
      filteredOut: money(num(totals.salidas)),
      pendingCount: Number(totals.pendientes),
    };
  }

  async reconciliations(
    scope: TenantScope,
    storeUuid?: string,
  ): Promise<ReconciliationRow[]> {
    const storeId = await this.storeId(scope, storeUuid);
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT br.uuid::text AS uuid, fa.name AS account_name,
             br.statement_start_date::text AS start_date,
             br.statement_end_date::text AS end_date,
             br.opening_balance, br.closing_balance, br.system_balance,
             br.difference_amount, br.status, br.completed_at,
             NULLIF(btrim(concat_ws(' ', cu.firstname, cu.lastname)), '') AS created_by_name,
             NULLIF(btrim(concat_ws(' ', pu.firstname, pu.lastname)), '') AS completed_by_name,
             coalesce(marcas.pendientes, 0)::text AS pendientes,
             coalesce(marcas.conciliados, 0)::text AS conciliados
        FROM bank_reconciliations br
        JOIN financial_accounts fa ON fa.id = br.financial_account_id
        LEFT JOIN users cu         ON cu.id = br.created_by
        LEFT JOIN users pu         ON pu.id = br.completed_by
        LEFT JOIN LATERAL (
          SELECT count(*) FILTER (WHERE NOT bt.reconciled) AS pendientes,
                 count(*) FILTER (WHERE bt.reconciled)     AS conciliados
            FROM bank_transactions bt
           WHERE bt.financial_account_id = br.financial_account_id
             AND bt.transaction_date BETWEEN br.statement_start_date
                                         AND br.statement_end_date
        ) marcas ON true
       WHERE fa.store_id = $1
       ORDER BY br.statement_end_date DESC, br.id DESC
      `,
      [storeId],
    );

    return rows.map((row): ReconciliationRow => {
      const status = row.status as string;
      const actions: string[] = [];
      if (status === 'DRAFT' || status === 'IN_PROGRESS') {
        actions.push('WORK', 'COMPLETE', 'CANCEL');
      }
      return {
        uuid: row.uuid as string,
        accountName: row.account_name as string,
        statementStartDate: new Date(row.start_date as string),
        statementEndDate: new Date(row.end_date as string),
        openingBalance: money(num(row.opening_balance)),
        closingBalance: money(num(row.closing_balance)),
        systemBalance: money(num(row.system_balance)),
        differenceAmount: money(num(row.difference_amount)),
        status,
        pendingCount: Number(row.pendientes),
        reconciledCount: Number(row.conciliados),
        createdByName: row.created_by_name,
        completedByName: row.completed_by_name,
        completedAt: date(row.completed_at),
        allowedActions: actions,
      };
    });
  }

  // ─── Ayudas ───────────────────────────────────────────────────────────────

  /** Lo que falta contabilizar, sumado. Se usa en tres sitios. */
  private async pendingTotals(
    storeId: number,
    from: string,
    to: string,
  ): Promise<{ count: number; amount: number }> {
    const timezone = await this.timezone(storeId);
    let count = 0;
    let amount = 0;
    for (const source of PENDING_SOURCES) {
      const [row]: Row[] = await this.dataSource.query(
        source.sql,
        paramsFor(source, storeId, from, to, timezone),
      );
      count += Number(row.total ?? 0);
      amount += num(row.amount);
    }
    return { count, amount: money(amount) };
  }

  /** Los saldos de las cuentas que el encabezado enseña, en una consulta. */
  private async mappedBalances(
    storeId: number,
    from: string,
    to: string,
  ): Promise<{
    cash: number;
    bank: number;
    receivable: number;
    payable: number;
    inventory: number;
    taxDue: number;
    revenue: number;
    costOfGoods: number;
    expenses: number;
    unclassified: number;
    unclassifiedCount: number;
  }> {
    const [row]: Row[] = await this.dataSource.query(
      `
      WITH enlaces AS (
        SELECT m.mapping_code, m.account_id
          FROM accounting_account_mappings m
         WHERE m.store_id = $1 AND m.is_active = true
      ),
      -- Los saldos de balance son acumulados hasta el corte; los de resultado,
      -- solo del período. Mezclarlos daría un "vendido este mes" que en
      -- realidad es el histórico.
      acumulado AS (
        SELECT l.account_id, sum(l.debit - l.credit) AS neto, count(*) AS movimientos
          FROM journal_entry_lines l
          JOIN journal_entries e ON e.id = l.journal_entry_id
         WHERE e.store_id = $1 AND e.status = 'POSTED' AND e.entry_date <= $3::date
         GROUP BY l.account_id
      ),
      periodo AS (
        SELECT l.account_id, sum(l.credit - l.debit) AS neto
          FROM journal_entry_lines l
          JOIN journal_entries e ON e.id = l.journal_entry_id
         WHERE e.store_id = $1 AND e.status = 'POSTED'
           AND e.entry_date BETWEEN $2::date AND $3::date
         GROUP BY l.account_id
      )
      SELECT
        coalesce((SELECT a.neto FROM acumulado a JOIN enlaces m ON m.account_id = a.account_id WHERE m.mapping_code = 'CASH'), 0) AS cash,
        coalesce((SELECT a.neto FROM acumulado a JOIN enlaces m ON m.account_id = a.account_id WHERE m.mapping_code = 'BANK'), 0) AS bank,
        coalesce((SELECT a.neto FROM acumulado a JOIN enlaces m ON m.account_id = a.account_id WHERE m.mapping_code = 'ACCOUNTS_RECEIVABLE'), 0) AS receivable,
        coalesce((SELECT -a.neto FROM acumulado a JOIN enlaces m ON m.account_id = a.account_id WHERE m.mapping_code = 'ACCOUNTS_PAYABLE'), 0) AS payable,
        coalesce((SELECT a.neto FROM acumulado a JOIN enlaces m ON m.account_id = a.account_id WHERE m.mapping_code = 'INVENTORY'), 0) AS inventory,
        coalesce((SELECT -a.neto FROM acumulado a JOIN enlaces m ON m.account_id = a.account_id WHERE m.mapping_code = 'VAT_PAYABLE'), 0)
          - coalesce((SELECT a.neto FROM acumulado a JOIN enlaces m ON m.account_id = a.account_id WHERE m.mapping_code = 'VAT_RECEIVABLE'), 0) AS tax_due,
        coalesce((SELECT a.neto FROM acumulado a JOIN enlaces m ON m.account_id = a.account_id WHERE m.mapping_code = 'UNCLASSIFIED'), 0) AS unclassified,
        coalesce((SELECT a.movimientos FROM acumulado a JOIN enlaces m ON m.account_id = a.account_id WHERE m.mapping_code = 'UNCLASSIFIED'), 0)::text AS unclassified_count,
        coalesce((SELECT sum(p.neto) FROM periodo p JOIN accounts ac ON ac.id = p.account_id WHERE ac.account_type = 'REVENUE'), 0) AS revenue,
        coalesce((SELECT -sum(p.neto) FROM periodo p JOIN accounts ac ON ac.id = p.account_id WHERE ac.account_type = 'EXPENSE' AND ac.code LIKE '51%'), 0) AS cogs,
        coalesce((SELECT -sum(p.neto) FROM periodo p JOIN accounts ac ON ac.id = p.account_id WHERE ac.account_type = 'EXPENSE' AND ac.code NOT LIKE '51%'), 0) AS expenses
      `,
      [storeId, from, to],
    );

    return {
      cash: money(num(row.cash)),
      bank: money(num(row.bank)),
      receivable: money(num(row.receivable)),
      payable: money(num(row.payable)),
      inventory: money(num(row.inventory)),
      taxDue: money(num(row.tax_due)),
      revenue: money(num(row.revenue)),
      costOfGoods: money(num(row.cogs)),
      expenses: money(num(row.expenses)),
      unclassified: money(num(row.unclassified)),
      unclassifiedCount: Number(row.unclassified_count),
    };
  }

  private plainLine(
    uuid: string | null,
    code: string,
    label: string,
    amount: number,
  ): StatementLine {
    return {
      accountUuid: uuid,
      accountCode: code,
      label,
      amount,
      previousAmount: null,
      change: null,
      shareOfRevenue: null,
      isTotal: false,
    };
  }

  private toEntryRow(
    row: Row,
    lines: JournalLineRow[] | null,
  ): JournalEntryRow {
    const status = row.status as string;
    const isManual = Boolean(row.is_manual);

    // Qué se puede hacer, decidido acá. Con la regla duplicada en el navegador,
    // un día la pantalla ofrece "anular" en un asiento contabilizado.
    const actions: string[] = [];
    if (status === 'DRAFT') {
      actions.push('POST', 'VOID');
      if (isManual) actions.push('EDIT');
    }
    // La anulación de una venta no se revierte a mano (ver `reverseEntry`).
    if (status === 'POSTED' && row.source_type !== 'SALE_CANCEL') {
      actions.push('REVERSE');
    }

    return {
      uuid: row.uuid as string,
      entryNumber: row.entry_number as string,
      entryDate: new Date(row.entry_date as string),
      description: row.description,
      status,
      journalCode: row.journal_code as string,
      journalName: row.journal_name as string,
      periodName: row.period_name,
      periodStatus: row.period_status,
      amount: money(num(row.amount)),
      lineCount: Number(row.lines ?? 0),
      sourceType: row.source_type,
      sourceId: row.source_id,
      isManual,
      createdByName: row.created_by_name,
      postedByName: row.posted_by_name,
      createdAt: new Date(row.created_at as string),
      postedAt: date(row.posted_at),
      reversalNumber: row.reversal_number,
      allowedActions: actions,
      lines,
    };
  }

  private journalOrder(order?: JournalOrder): string {
    if (order === JournalOrder.CHRONOLOGICAL) {
      return 'e.entry_date ASC, e.id ASC';
    }
    if (order === JournalOrder.AMOUNT) return 'tot.amount DESC NULLS LAST';
    return 'e.entry_date DESC, e.id DESC';
  }

  /** El mismo largo de rango justo antes, para comparar. */
  private previousRange(
    from: string,
    to: string,
  ): { from: string; to: string } {
    const start = new Date(`${from}T12:00:00Z`);
    const end = new Date(`${to}T12:00:00Z`);
    const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
    const previousEnd = new Date(start.getTime() - 86_400_000);
    const previousStart = new Date(
      previousEnd.getTime() - (days - 1) * 86_400_000,
    );
    return {
      from: previousStart.toISOString().slice(0, 10),
      to: previousEnd.toISOString().slice(0, 10),
    };
  }

  /** La zona horaria de la tienda. */
  private async timezone(storeId: number): Promise<string> {
    const [row]: Row[] = await this.dataSource.query(
      `SELECT coalesce(timezone, 'America/Managua') AS tz FROM stores
        WHERE id = $1`,
      [storeId],
    );
    return (row?.tz as string) ?? 'America/Managua';
  }

  private today(): string {
    return new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }

  private monthStart(): string {
    return `${this.today().slice(0, 7)}-01`;
  }

  private monthEnd(): string {
    const today = new Date(`${this.monthStart()}T12:00:00Z`);
    today.setUTCMonth(today.getUTCMonth() + 1);
    today.setUTCDate(0);
    return today.toISOString().slice(0, 10);
  }

  /** La tienda del alcance sobre la que se consulta. */
  private async storeId(
    scope: TenantScope,
    storeUuid?: string,
  ): Promise<number> {
    if (storeUuid) {
      const [row]: Row[] = await this.dataSource.query(
        `SELECT id::text AS id FROM stores
          WHERE uuid = $1 AND id = ANY($2::bigint[])`,
        [storeUuid, scope.effectiveStoreIds],
      );
      if (!row) throw new NotFoundException('Esa tienda no existe.');
      return Number(row.id);
    }
    // Sin tienda pedida, la primera del alcance: la contabilidad es de una
    // tienda concreta y sumar los libros de dos negocios no significa nada.
    const [first] = scope.effectiveStoreIds;
    if (first === undefined) {
      throw new NotFoundException('No hay una tienda asignada a esta cuenta.');
    }
    return first;
  }
}
