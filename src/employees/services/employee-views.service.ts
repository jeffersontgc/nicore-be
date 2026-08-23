import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import {
  EmployeeOrder,
  FetchAttendanceArgs,
  FetchEmployeeDirectoryArgs,
  FetchLeavesArgs,
} from '../dto/fetch-employee-views.args';
import {
  AttendanceRow,
  AttendanceView,
  CompensationRow,
  ContractRow,
  DepartmentRow,
  EmployeeDirectoryView,
  EmployeeDocumentRow,
  EmployeeProfile,
  EmployeeRow,
  LeaveRow,
  LeavesView,
  LeaveTypeRow,
  PositionHistoryRow,
  PositionRow,
  ScheduleRow,
  StatusHistoryRow,
} from '../models/employee-views';

type Row = Record<string, string | null>;

const num = (value: string | null): number => Number(value ?? 0);
const maybe = (value: string | null): number | null =>
  value === null ? null : Number(value);
const money = (value: number): number => Math.round(value * 100) / 100;
const date = (value: string | null): Date | null =>
  value ? new Date(value) : null;

/**
 * Las pantallas de personal.
 *
 * **Casi todo lo que la pantalla enseña es derivado, no guardado.** Si alguien
 * está fichado ahora, si hoy está de permiso, cuántos días lleva en el negocio,
 * si su contrato vence pronto, si tiene papeles caducados: nada de eso es una
 * columna. Guardarlo obligaría a mantenerlo al día con un proceso que un día no
 * corre, y entonces la pantalla diría que alguien está trabajando cuando lleva
 * dos meses fuera.
 *
 * **El estado `ON_LEAVE` de la ficha y "hoy está de permiso" son dos cosas
 * distintas** a propósito. El primero es una decisión administrativa que alguien
 * tomó; el segundo se deduce de los permisos aprobados. Si el estado se moviera
 * solo, haría falta un proceso que lo devuelva, y el día que ese proceso falle
 * quedaría gente marcada de vacaciones para siempre.
 */
@Injectable()
export class EmployeeViewsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Lo que se sabe de cada persona sin mirar su ficha.
   *
   * Un fragmento y no una vista de la base porque necesita el rango y la zona
   * horaria; y compartido entre el directorio y la ficha para que las dos
   * pantallas digan lo mismo de la misma persona.
   *
   * Parámetros: `$1` tienda, `$2` zona, `$3` desde, `$4` hasta.
   *
   * **Ningún `CURRENT_DATE` suelto.** Todo lo que compara con "hoy" —la
   * antigüedad, los días para que venza el contrato, si un sueldo está vigente,
   * si un papel caduca pronto— usa la zona de la tienda. Con `CURRENT_DATE`, que
   * es UTC, un contrato que vence hoy se leía como vencido ayer durante las seis
   * últimas horas de cada día en Nicaragua.
   */
  private readonly summarySelect = `
    SELECT e.uuid::text AS uuid,
           btrim(e.firstname || ' ' || e.lastname) AS full_name,
           e.employee_code, e.status, e.phone, e.email,
           e.hire_date::text AS hire_date,
           e.termination_date::text AS termination_date,
           CASE WHEN e.hire_date IS NOT NULL
                THEN (extract(year FROM age(
                       coalesce(e.termination_date, (CURRENT_TIMESTAMP AT TIME ZONE $2)::date),
                       e.hire_date)) * 12
                      + extract(month FROM age(
                       coalesce(e.termination_date, (CURRENT_TIMESTAMP AT TIME ZONE $2)::date),
                       e.hire_date)))::int END AS tenure_months,
           (acceso.total > 0) AS has_access,
           puesto.position_name, puesto.department_name,
           sucursales.nombres AS branch_names,
           contrato.contract_type,
           contrato.end_date::text AS contract_end_date,
           CASE WHEN contrato.end_date IS NOT NULL
                THEN (contrato.end_date - (CURRENT_TIMESTAMP AT TIME ZONE $2)::date) END AS contract_days_left,
           sueldo.amount AS base_salary,
           plan.name AS commission_plan_name,
           turno.check_in AS clocked_in_since,
           permiso.type_name AS leave_type_today,
           coalesce(pendientes.total, 0)::text AS pending_leave_count,
           coalesce(papeles.total, 0)::text AS expiring_document_count,
           coalesce(asistencia.trabajado, 0)::text AS worked_minutes,
           coalesce(asistencia.extra, 0)::text AS overtime_minutes,
           coalesce(asistencia.tarde, 0)::text AS late_count,
           coalesce(asistencia.ausente, 0)::text AS absent_count
      FROM employees e
      LEFT JOIN LATERAL (
        SELECT count(*) AS total FROM employee_users eu
         WHERE eu.employee_id = e.id
      ) acceso ON true
      LEFT JOIN LATERAL (
        SELECT p.name AS position_name, d.name AS department_name,
               p.uuid AS position_uuid, d.uuid AS department_uuid
          FROM employee_positions ep
          JOIN positions p        ON p.id = ep.position_id
          LEFT JOIN departments d ON d.id = p.department_id
         WHERE ep.employee_id = e.id AND ep.end_date IS NULL
         ORDER BY ep.is_primary DESC, ep.start_date DESC LIMIT 1
      ) puesto ON true
      LEFT JOIN LATERAL (
        SELECT string_agg(b.name, ', ' ORDER BY eb.is_primary DESC, b.name)
                 AS nombres
          FROM employee_branches eb
          JOIN store_branches b ON b.id = eb.store_branch_id
         WHERE eb.employee_id = e.id AND eb.end_date IS NULL
      ) sucursales ON true
      LEFT JOIN LATERAL (
        SELECT c.contract_type, c.end_date
          FROM employee_contracts c
         WHERE c.employee_id = e.id AND c.status = 'ACTIVE'
         ORDER BY c.start_date DESC LIMIT 1
      ) contrato ON true
      LEFT JOIN LATERAL (
        SELECT co.amount FROM employee_compensation co
         WHERE co.employee_id = e.id
           AND co.compensation_type = 'BASE_SALARY'
           AND co.effective_from <= (CURRENT_TIMESTAMP AT TIME ZONE $2)::date
           AND (co.effective_to IS NULL OR co.effective_to >= (CURRENT_TIMESTAMP AT TIME ZONE $2)::date)
         ORDER BY co.effective_from DESC LIMIT 1
      ) sueldo ON true
      LEFT JOIN LATERAL (
        SELECT p.name FROM employee_commission_plans ecp
          JOIN commission_plans p ON p.id = ecp.commission_plan_id
         WHERE ecp.employee_id = e.id AND ecp.is_active = true
           AND ecp.valid_from <= (CURRENT_TIMESTAMP AT TIME ZONE $2)::date
           AND (ecp.valid_to IS NULL OR ecp.valid_to >= (CURRENT_TIMESTAMP AT TIME ZONE $2)::date)
         ORDER BY ecp.valid_from DESC LIMIT 1
      ) plan ON true
      LEFT JOIN LATERAL (
        SELECT a.check_in FROM employee_attendance a
         WHERE a.employee_id = e.id AND a.check_out IS NULL
         ORDER BY a.check_in DESC LIMIT 1
      ) turno ON true
      LEFT JOIN LATERAL (
        SELECT t.name AS type_name FROM employee_leaves l
          JOIN employee_leave_types t ON t.id = l.leave_type_id
         WHERE l.employee_id = e.id AND l.status = 'APPROVED'
           AND (CURRENT_TIMESTAMP AT TIME ZONE $2)::date
                 BETWEEN l.start_date AND l.end_date
         LIMIT 1
      ) permiso ON true
      LEFT JOIN LATERAL (
        SELECT count(*) AS total FROM employee_leaves l
         WHERE l.employee_id = e.id AND l.status = 'PENDING'
      ) pendientes ON true
      LEFT JOIN LATERAL (
        SELECT count(*) AS total FROM employee_documents d
         WHERE d.employee_id = e.id AND d.expires_at IS NOT NULL
           AND d.expires_at::date <= (CURRENT_TIMESTAMP AT TIME ZONE $2)::date + 30
      ) papeles ON true
      LEFT JOIN LATERAL (
        SELECT sum(a.worked_minutes) AS trabajado,
               sum(a.overtime_minutes) AS extra,
               count(*) FILTER (WHERE a.status = 'LATE') AS tarde,
               count(*) FILTER (WHERE a.status = 'ABSENT') AS ausente
          FROM employee_attendance a
         WHERE a.employee_id = e.id
           AND (a.check_in AT TIME ZONE $2)::date BETWEEN $3::date AND $4::date
      ) asistencia ON true`;

  private toRow(row: Row): EmployeeRow {
    return {
      uuid: row.uuid as string,
      fullName: row.full_name as string,
      employeeCode: row.employee_code,
      status: row.status as string,
      positionName: row.position_name,
      departmentName: row.department_name,
      branchNames: row.branch_names,
      phone: row.phone,
      email: row.email,
      hireDate: date(row.hire_date),
      terminationDate: date(row.termination_date),
      tenureMonths: maybe(row.tenure_months),
      hasAccess: Boolean(row.has_access),
      contractType: row.contract_type,
      contractEndDate: date(row.contract_end_date),
      contractDaysLeft: maybe(row.contract_days_left),
      baseSalary: row.base_salary === null ? null : money(num(row.base_salary)),
      commissionPlanName: row.commission_plan_name,
      isClockedIn: row.clocked_in_since !== null,
      clockedInSince: date(row.clocked_in_since),
      isOnLeaveToday: row.leave_type_today !== null,
      leaveTypeToday: row.leave_type_today,
      pendingLeaveCount: Number(row.pending_leave_count),
      expiringDocumentCount: Number(row.expiring_document_count),
      workedMinutes: Number(row.worked_minutes),
      overtimeMinutes: Number(row.overtime_minutes),
      lateCount: Number(row.late_count),
      absentCount: Number(row.absent_count),
    };
  }

  // ─── El directorio ────────────────────────────────────────────────────────

  async directory(
    scope: TenantScope,
    args: FetchEmployeeDirectoryArgs,
  ): Promise<EmployeeDirectoryView> {
    const store = await this.storeInfo(scope, args.storeUuid);
    const skip = (args.page - 1) * args.take;
    const from = args.from ?? this.monthStart();
    const to = args.to ?? this.today();

    const params: unknown[] = [
      store.id,
      store.timezone,
      from,
      to,
      args.search?.trim() || null,
      args.statuses && args.statuses.length > 0 ? args.statuses : null,
      args.branchUuid ?? null,
      args.positionUuid ?? null,
      args.departmentUuid ?? null,
      args.clockedInOnly ?? null,
      args.onLeaveTodayOnly ?? null,
      args.withoutContractOnly ?? null,
      args.contractExpiringOnly ?? null,
      args.expiringDocumentsOnly ?? null,
      args.withAccessOnly ?? null,
      args.withoutCommissionPlanOnly ?? null,
    ];

    const where = `
        e.store_id = $1 AND e.deleted_at IS NULL
    AND ($5::text IS NULL
         OR e.firstname ILIKE '%' || $5 || '%'
         OR e.lastname ILIKE '%' || $5 || '%'
         OR e.employee_code ILIKE '%' || $5 || '%'
         OR e.identity_document ILIKE '%' || $5 || '%'
         OR e.email ILIKE '%' || $5 || '%'
         OR e.phone ILIKE '%' || $5 || '%')
    AND ($6::text[] IS NULL OR e.status = ANY($6::text[]))
    AND ($7::uuid IS NULL OR EXISTS (
          SELECT 1 FROM employee_branches eb
            JOIN store_branches b ON b.id = eb.store_branch_id
           WHERE eb.employee_id = e.id AND eb.end_date IS NULL
             AND b.uuid = $7::uuid))
    AND ($8::uuid IS NULL OR puesto.position_uuid = $8::uuid)
    AND ($9::uuid IS NULL OR puesto.department_uuid = $9::uuid)
    AND ($10::boolean IS NULL OR $10 = false OR turno.check_in IS NOT NULL)
    AND ($11::boolean IS NULL OR $11 = false OR permiso.type_name IS NOT NULL)
    AND ($12::boolean IS NULL OR $12 = false OR contrato.contract_type IS NULL)
    AND ($13::boolean IS NULL OR $13 = false
         OR (contrato.end_date IS NOT NULL
             AND contrato.end_date <= (CURRENT_TIMESTAMP AT TIME ZONE $2)::date + 30))
    AND ($14::boolean IS NULL OR $14 = false OR papeles.total > 0)
    AND ($15::boolean IS NULL OR $15 = false OR acceso.total > 0)
    AND ($16::boolean IS NULL OR $16 = false OR plan.name IS NULL)`;

    const rows: Row[] = await this.dataSource.query(
      `
      WITH gente AS (
        ${this.summarySelect}
         WHERE ${where}
      )
      SELECT * FROM gente
       ORDER BY ${this.order(args.order)}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}
      `,
      [...params, args.take, skip],
    );

    const [totals]: Row[] = await this.dataSource.query(
      `
      WITH gente AS (
        ${this.summarySelect}
         WHERE ${where}
      )
      SELECT count(*)::text AS total,
             count(*) FILTER (WHERE status = 'ACTIVE')::text AS activos,
             count(*) FILTER (WHERE leave_type_today IS NOT NULL)::text
               AS de_permiso,
             count(*) FILTER (WHERE clocked_in_since IS NOT NULL)::text
               AS fichados,
             coalesce(sum(base_salary), 0) AS nomina,
             coalesce(sum(pending_leave_count::int), 0)::text AS permisos,
             coalesce(sum(expiring_document_count::int), 0)::text AS papeles,
             count(*) FILTER (WHERE contract_type IS NULL
                                AND status = 'ACTIVE')::text AS sin_contrato
        FROM gente
      `,
      params,
    );

    const total = Number(totals.total);
    return {
      data: rows.map((row) => this.toRow(row)),
      total,
      currentPage: args.page,
      lastPage: Math.ceil(total / args.take) || 1,
      activeCount: Number(totals.activos),
      onLeaveCount: Number(totals.de_permiso),
      clockedInCount: Number(totals.fichados),
      monthlyPayroll: money(num(totals.nomina)),
      pendingLeaveCount: Number(totals.permisos),
      expiringDocumentCount: Number(totals.papeles),
      withoutContractCount: Number(totals.sin_contrato),
    };
  }

  // ─── La ficha ─────────────────────────────────────────────────────────────

  async profile(
    scope: TenantScope,
    storeUuid: string | undefined,
    employeeUuid: string,
    from?: string,
    to?: string,
  ): Promise<EmployeeProfile> {
    const store = await this.storeInfo(scope, storeUuid);
    const rangeFrom = from ?? this.monthStart();
    const rangeTo = to ?? this.today();

    const [summary]: Row[] = await this.dataSource.query(
      `${this.summarySelect}
        WHERE e.store_id = $1 AND e.deleted_at IS NULL AND e.uuid = $5::uuid`,
      [store.id, store.timezone, rangeFrom, rangeTo, employeeUuid],
    );
    if (!summary) throw new NotFoundException('Esa persona no existe.');

    const [extra]: Row[] = await this.dataSource.query(
      `SELECT e.id::text AS id, e.identity_document,
              e.birth_date::text AS birth_date, e.address,
              e.emergency_contact_name, e.emergency_contact_phone
         FROM employees e WHERE e.uuid = $1 AND e.store_id = $2`,
      [employeeUuid, store.id],
    );
    const employeeId = Number(extra.id);

    const contracts: Row[] = await this.dataSource.query(
      `SELECT uuid::text AS uuid, contract_type, start_date::text AS start_date,
              end_date::text AS end_date, salary, currency_code, working_hours,
              status,
              CASE WHEN end_date IS NOT NULL
                   THEN (end_date - (CURRENT_TIMESTAMP AT TIME ZONE $2)::date) END AS days_left,
              (status = 'ACTIVE'
               AND start_date <= (CURRENT_TIMESTAMP AT TIME ZONE $2)::date
               AND (end_date IS NULL OR end_date >= (CURRENT_TIMESTAMP AT TIME ZONE $2)::date)) AS vigente
         FROM employee_contracts
        WHERE employee_id = $1
        ORDER BY start_date DESC`,
      [employeeId, store.timezone],
    );

    const compensation: Row[] = await this.dataSource.query(
      `SELECT uuid::text AS uuid, compensation_type, amount, currency_code,
              effective_from::text AS effective_from,
              effective_to::text AS effective_to,
              (effective_from <= (CURRENT_TIMESTAMP AT TIME ZONE $2)::date
               AND (effective_to IS NULL OR effective_to >= (CURRENT_TIMESTAMP AT TIME ZONE $2)::date))
                AS vigente
         FROM employee_compensation
        WHERE employee_id = $1
        ORDER BY effective_from DESC, compensation_type`,
      [employeeId, store.timezone],
    );

    const schedule: Row[] = await this.dataSource.query(
      `SELECT day_of_week::text AS day_of_week,
              start_time::text AS start_time, end_time::text AS end_time,
              break_start_time::text AS break_start_time,
              break_end_time::text AS break_end_time, is_day_off,
              coalesce(round(
                extract(epoch FROM (end_time - start_time)) / 60
                - coalesce(extract(epoch FROM
                    (break_end_time - break_start_time)) / 60, 0)
              ), 0)::text AS previsto
         FROM employee_schedules
        WHERE employee_id = $1
        ORDER BY day_of_week`,
      [employeeId],
    );

    const documents: Row[] = await this.dataSource.query(
      `SELECT uuid::text AS uuid, document_type, name, file_url,
              expires_at, created_at,
              CASE WHEN expires_at IS NOT NULL
                   THEN (expires_at::date - (CURRENT_TIMESTAMP AT TIME ZONE $2)::date) END AS days_to_expiry
         FROM employee_documents
        WHERE employee_id = $1
        ORDER BY expires_at NULLS LAST, created_at DESC`,
      [employeeId, store.timezone],
    );

    const history: Row[] = await this.dataSource.query(
      `SELECT h.old_status, h.new_status, h.reason, h.created_at,
              NULLIF(btrim(concat_ws(' ', u.firstname, u.lastname)), '') AS quien
         FROM employee_status_history h
         LEFT JOIN users u ON u.id = h.changed_by
        WHERE h.employee_id = $1
        ORDER BY h.created_at DESC`,
      [employeeId],
    );

    const positions: Row[] = await this.dataSource.query(
      `SELECT p.name AS position_name, d.name AS department_name,
              ep.start_date::text AS start_date, ep.end_date::text AS end_date,
              (ep.end_date IS NULL) AS vigente
         FROM employee_positions ep
         JOIN positions p        ON p.id = ep.position_id
         LEFT JOIN departments d ON d.id = p.department_id
        WHERE ep.employee_id = $1
        ORDER BY ep.start_date DESC`,
      [employeeId],
    );

    const leaves = await this.leaveRows(
      `WHERE l.employee_id = $1 ORDER BY l.start_date DESC LIMIT 10`,
      [employeeId, store.timezone],
      2,
    );

    const attendance = await this.attendanceRows(
      `WHERE a.employee_id = $1 ORDER BY a.check_in DESC LIMIT 15`,
      [employeeId, store.timezone],
      2,
    );

    // Lo que vendió y lo que se le debe: son las dos cifras que se buscan en la
    // ficha de un vendedor, y viven en otros módulos.
    const [sales]: Row[] = await this.dataSource.query(
      `
      SELECT coalesce(sum(s.total), 0) AS vendido,
             count(*)::text AS ventas,
             coalesce((
               SELECT sum(ce.commission_amount) FROM commission_entries ce
                WHERE ce.employee_id = $1
                  AND ce.status IN ('PENDING', 'APPROVED')
             ), 0) AS comision
        FROM sales s
       WHERE s.store_id = $2
         AND s.status NOT IN ('DRAFT', 'CANCELLED')
         AND (coalesce(s.completed_at, s.created_at) AT TIME ZONE $3)::date
               BETWEEN $4::date AND $5::date
         AND (
           EXISTS (SELECT 1 FROM sale_sellers ss
                    WHERE ss.sale_id = s.id AND ss.employee_id = $1)
           OR (NOT EXISTS (SELECT 1 FROM sale_sellers x WHERE x.sale_id = s.id)
               AND EXISTS (SELECT 1 FROM employee_users eu
                            WHERE eu.employee_id = $1
                              AND eu.user_id = s.created_by))
         )
      `,
      [employeeId, store.id, store.timezone, rangeFrom, rangeTo],
    );

    const weekly = schedule.reduce((sum, day) => sum + Number(day.previsto), 0);

    return {
      summary: this.toRow(summary),
      identityDocument: extra.identity_document,
      birthDate: date(extra.birth_date),
      address: extra.address,
      emergencyContactName: extra.emergency_contact_name,
      emergencyContactPhone: extra.emergency_contact_phone,
      contracts: contracts.map((row): ContractRow => ({
        uuid: row.uuid as string,
        contractType: row.contract_type as string,
        startDate: new Date(row.start_date as string),
        endDate: date(row.end_date),
        salary: row.salary === null ? null : money(num(row.salary)),
        currencyCode: row.currency_code,
        workingHours: maybe(row.working_hours),
        status: row.status as string,
        daysLeft: maybe(row.days_left),
        isCurrent: Boolean(row.vigente),
      })),
      compensation: compensation.map((row): CompensationRow => ({
        uuid: row.uuid as string,
        compensationType: row.compensation_type as string,
        amount: money(num(row.amount)),
        currencyCode: row.currency_code,
        effectiveFrom: new Date(row.effective_from as string),
        effectiveTo: date(row.effective_to),
        isCurrent: Boolean(row.vigente),
      })),
      schedule: schedule.map((row): ScheduleRow => ({
        dayOfWeek: Number(row.day_of_week),
        startTime: row.start_time,
        endTime: row.end_time,
        breakStartTime: row.break_start_time,
        breakEndTime: row.break_end_time,
        isDayOff: Boolean(row.is_day_off),
        plannedMinutes: Number(row.previsto),
      })),
      documents: documents.map((row): EmployeeDocumentRow => ({
        uuid: row.uuid as string,
        documentType: row.document_type as string,
        name: row.name as string,
        fileUrl: row.file_url as string,
        expiresAt: date(row.expires_at),
        daysToExpiry: maybe(row.days_to_expiry),
        createdAt: new Date(row.created_at as string),
      })),
      statusHistory: history.map((row): StatusHistoryRow => ({
        oldStatus: row.old_status,
        newStatus: row.new_status as string,
        reason: row.reason,
        changedByName: row.quien,
        changedAt: new Date(row.created_at as string),
      })),
      positionHistory: positions.map((row): PositionHistoryRow => ({
        positionName: row.position_name as string,
        departmentName: row.department_name,
        startDate: new Date(row.start_date as string),
        endDate: date(row.end_date),
        isCurrent: Boolean(row.vigente),
      })),
      recentLeaves: leaves,
      recentAttendance: attendance,
      salesTotal: money(num(sales.vendido)),
      salesCount: Number(sales.ventas),
      commissionOwed: money(num(sales.comision)),
      weeklyPlannedMinutes: weekly,
    };
  }

  // ─── Asistencia ───────────────────────────────────────────────────────────

  async attendance(
    scope: TenantScope,
    args: FetchAttendanceArgs,
  ): Promise<AttendanceView> {
    const store = await this.storeInfo(scope, args.storeUuid);
    const skip = (args.page - 1) * args.take;

    const params: unknown[] = [
      store.id,
      store.timezone,
      args.employeeUuid ?? null,
      args.branchUuid ?? null,
      args.statuses && args.statuses.length > 0 ? args.statuses : null,
      args.from ?? null,
      args.to ?? null,
      args.openOnly ?? null,
      args.overtimeOnly ?? null,
    ];

    const where = `
        e.store_id = $1 AND e.deleted_at IS NULL
    AND ($3::uuid IS NULL OR e.uuid = $3::uuid)
    AND ($4::uuid IS NULL OR b.uuid = $4::uuid)
    AND ($5::text[] IS NULL OR a.status = ANY($5::text[]))
    AND ($6::date IS NULL OR (a.check_in AT TIME ZONE $2)::date >= $6::date)
    AND ($7::date IS NULL OR (a.check_in AT TIME ZONE $2)::date <= $7::date)
    AND ($8::boolean IS NULL OR $8 = false OR a.check_out IS NULL)
    AND ($9::boolean IS NULL OR $9 = false OR a.overtime_minutes > 0)`;

    const rows = await this.attendanceRows(
      `WHERE ${where}
        ORDER BY a.check_in DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, args.take, skip],
      2,
    );

    const [totals]: Row[] = await this.dataSource.query(
      `
      SELECT count(*)::text AS total,
             coalesce(sum(a.worked_minutes), 0)::text AS trabajado,
             coalesce(sum(a.overtime_minutes), 0)::text AS extra,
             count(*) FILTER (WHERE a.status = 'LATE')::text AS tarde,
             count(*) FILTER (WHERE a.check_out IS NULL)::text AS abiertos
        FROM employee_attendance a
        JOIN employees e ON e.id = a.employee_id
        LEFT JOIN store_branches b ON b.id = a.store_branch_id
       WHERE ${where}
      `,
      params,
    );

    const total = Number(totals.total);
    return {
      data: rows,
      total,
      currentPage: args.page,
      lastPage: Math.ceil(total / args.take) || 1,
      workedMinutes: Number(totals.trabajado),
      overtimeMinutes: Number(totals.extra),
      lateCount: Number(totals.tarde),
      openCount: Number(totals.abiertos),
    };
  }

  /**
   * Los turnos, con lo previsto por su horario.
   *
   * `tzIndex` dice en qué posición va la zona horaria dentro de `params`. Se
   * pasa como número y no se interpola el texto de la zona en el SQL: aunque
   * venga de `stores.timezone` y no de nadie de fuera, meter un valor de la base
   * dentro de una sentencia es una costumbre que un día se aplica a un campo que
   * sí escribe un usuario.
   */
  private async attendanceRows(
    tail: string,
    params: unknown[],
    tzIndex: number,
  ): Promise<AttendanceRow[]> {
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT a.uuid::text AS uuid, e.uuid::text AS employee_uuid,
             btrim(e.firstname || ' ' || e.lastname) AS employee_name,
             a.check_in, a.check_out, a.worked_minutes, a.overtime_minutes,
             a.status, a.notes, b.name AS branch_name,
             coalesce(round(
               extract(epoch FROM (s.end_time - s.start_time)) / 60
               - coalesce(extract(epoch FROM
                   (s.break_end_time - s.break_start_time)) / 60, 0)
             ), 0)::text AS previsto
        FROM employee_attendance a
        JOIN employees e ON e.id = a.employee_id
        LEFT JOIN store_branches b ON b.id = a.store_branch_id
        LEFT JOIN employee_schedules s
               ON s.employee_id = a.employee_id
              AND s.day_of_week = extract(dow FROM
                    (a.check_in AT TIME ZONE $${tzIndex}))::int
      ${tail}
      `,
      params,
    );

    return rows.map((row): AttendanceRow => ({
      uuid: row.uuid as string,
      employeeUuid: row.employee_uuid as string,
      employeeName: row.employee_name as string,
      checkIn: new Date(row.check_in as string),
      checkOut: date(row.check_out),
      workedMinutes: Number(row.worked_minutes ?? 0),
      overtimeMinutes: Number(row.overtime_minutes ?? 0),
      plannedMinutes: Number(row.previsto),
      status: row.status as string,
      branchName: row.branch_name,
      notes: row.notes,
      isOpen: row.check_out === null,
    }));
  }

  // ─── Ausencias ────────────────────────────────────────────────────────────

  async leaves(scope: TenantScope, args: FetchLeavesArgs): Promise<LeavesView> {
    const store = await this.storeInfo(scope, args.storeUuid);
    const skip = (args.page - 1) * args.take;

    const params: unknown[] = [
      store.id,
      store.timezone,
      args.employeeUuid ?? null,
      args.leaveTypeUuid ?? null,
      args.statuses && args.statuses.length > 0 ? args.statuses : null,
      args.from ?? null,
      args.to ?? null,
      args.activeTodayOnly ?? null,
      args.unpaidOnly ?? null,
    ];

    const where = `
        e.store_id = $1 AND e.deleted_at IS NULL
    AND ($3::uuid IS NULL OR e.uuid = $3::uuid)
    AND ($4::uuid IS NULL OR t.uuid = $4::uuid)
    AND ($5::text[] IS NULL OR l.status = ANY($5::text[]))
    AND ($6::date IS NULL OR l.end_date >= $6::date)
    AND ($7::date IS NULL OR l.start_date <= $7::date)
    AND ($8::boolean IS NULL OR $8 = false
         OR ((CURRENT_TIMESTAMP AT TIME ZONE $2)::date
               BETWEEN l.start_date AND l.end_date
             AND l.status = 'APPROVED'))
    AND ($9::boolean IS NULL OR $9 = false OR t.is_paid = false)`;

    const rows = await this.leaveRows(
      `WHERE ${where}
        ORDER BY l.status = 'PENDING' DESC, l.start_date DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, args.take, skip],
      2,
    );

    const [totals]: Row[] = await this.dataSource.query(
      `
      SELECT count(*)::text AS total,
             count(*) FILTER (WHERE l.status = 'PENDING')::text AS pendientes,
             coalesce(sum(l.end_date - l.start_date + 1)
               FILTER (WHERE t.is_paid AND l.status = 'APPROVED'), 0)::text
               AS pagados,
             coalesce(sum(l.end_date - l.start_date + 1)
               FILTER (WHERE NOT t.is_paid AND l.status = 'APPROVED'), 0)::text
               AS sin_pagar
        FROM employee_leaves l
        JOIN employees e            ON e.id = l.employee_id
        JOIN employee_leave_types t ON t.id = l.leave_type_id
       WHERE ${where}
      `,
      params,
    );

    const total = Number(totals.total);
    return {
      data: rows,
      total,
      currentPage: args.page,
      lastPage: Math.ceil(total / args.take) || 1,
      pendingCount: Number(totals.pendientes),
      paidDayCount: Number(totals.pagados),
      unpaidDayCount: Number(totals.sin_pagar),
    };
  }

  /** Las ausencias. `tzIndex` como en `attendanceRows`. */
  private async leaveRows(
    tail: string,
    params: unknown[],
    tzIndex: number,
  ): Promise<LeaveRow[]> {
    const zone = `$${tzIndex}`;
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT l.uuid::text AS uuid, e.uuid::text AS employee_uuid,
             btrim(e.firstname || ' ' || e.lastname) AS employee_name,
             t.name AS type_name, t.is_paid,
             l.start_date::text AS start_date, l.end_date::text AS end_date,
             (l.end_date - l.start_date + 1)::text AS dias,
             l.status, l.reason, l.approved_at,
             NULLIF(btrim(concat_ws(' ', u.firstname, u.lastname)), '')
               AS approved_by_name,
             ((CURRENT_TIMESTAMP AT TIME ZONE ${zone})::date
                BETWEEN l.start_date AND l.end_date) AS hoy,
             coalesce(sol.nombres, '{}') AS solapados
        FROM employee_leaves l
        JOIN employees e            ON e.id = l.employee_id
        JOIN employee_leave_types t ON t.id = l.leave_type_id
        LEFT JOIN users u           ON u.id = l.approved_by
        /*
         * Quién más está de permiso esos mismos días.
         *
         * Es el dato que decide un permiso y no estaba: autorizar cuatro días
         * es fácil hasta que resulta que la otra persona del mostrador también
         * los tiene pedidos y la tienda se queda sola. Va en un LATERAL dentro
         * de la misma consulta y no en una llamada por fila —serían N+1 sobre
         * una lista que se abre entera— y solo cuenta los ya autorizados: los
         * que también esperan respuesta no bloquean nada todavía.
         */
        LEFT JOIN LATERAL (
          SELECT array_agg(DISTINCT btrim(o.firstname || ' ' || o.lastname)
                           ORDER BY btrim(o.firstname || ' ' || o.lastname))
                 AS nombres
            FROM employee_leaves ol
            JOIN employees o ON o.id = ol.employee_id
           WHERE o.store_id = e.store_id
             AND ol.id <> l.id
             AND ol.status = 'APPROVED'
             AND ol.start_date <= l.end_date
             AND ol.end_date   >= l.start_date
        ) sol ON true
      ${tail}
      `,
      params,
    );

    return rows.map((row): LeaveRow => {
      const status = row.status as string;
      const actions: string[] = [];
      if (status === 'PENDING') actions.push('APPROVE', 'REJECT', 'CANCEL');
      if (status === 'APPROVED') actions.push('CANCEL');

      return {
        uuid: row.uuid as string,
        employeeUuid: row.employee_uuid as string,
        employeeName: row.employee_name as string,
        leaveTypeName: row.type_name as string,
        isPaid: Boolean(row.is_paid),
        startDate: new Date(row.start_date as string),
        endDate: new Date(row.end_date as string),
        dayCount: Number(row.dias),
        status,
        reason: row.reason,
        approvedByName: row.approved_by_name,
        approvedAt: date(row.approved_at),
        isActiveToday: Boolean(row.hoy) && status === 'APPROVED',
        overlappingNames: (row.solapados as string[] | null) ?? [],
        allowedActions: actions,
      };
    });
  }

  // ─── Los catálogos ────────────────────────────────────────────────────────

  async departments(
    scope: TenantScope,
    storeUuid?: string,
  ): Promise<DepartmentRow[]> {
    const store = await this.storeInfo(scope, storeUuid);
    const rows: Row[] = await this.dataSource.query(
      `SELECT d.uuid::text AS uuid, d.name, d.description, d.is_active,
              coalesce(p.total, 0)::text AS puestos,
              coalesce(g.total, 0)::text AS gente
         FROM departments d
         LEFT JOIN LATERAL (
           SELECT count(*) AS total FROM positions p
            WHERE p.department_id = d.id AND p.is_active = true
         ) p ON true
         LEFT JOIN LATERAL (
           SELECT count(DISTINCT ep.employee_id) AS total
             FROM employee_positions ep
             JOIN positions po ON po.id = ep.position_id
            WHERE po.department_id = d.id AND ep.end_date IS NULL
         ) g ON true
        WHERE d.store_id = $1
        ORDER BY d.is_active DESC, d.name`,
      [store.id],
    );

    return rows.map((row) => ({
      uuid: row.uuid as string,
      name: row.name as string,
      description: row.description,
      isActive: Boolean(row.is_active),
      positionCount: Number(row.puestos),
      employeeCount: Number(row.gente),
    }));
  }

  async positions(
    scope: TenantScope,
    storeUuid?: string,
  ): Promise<PositionRow[]> {
    const store = await this.storeInfo(scope, storeUuid);
    const rows: Row[] = await this.dataSource.query(
      `SELECT p.uuid::text AS uuid, p.name, p.description, p.is_active,
              d.name AS department_name, d.uuid::text AS department_uuid,
              coalesce(g.total, 0)::text AS gente,
              g.promedio
         FROM positions p
         LEFT JOIN departments d ON d.id = p.department_id
         LEFT JOIN LATERAL (
           SELECT count(*) AS total, avg(sueldo.amount) AS promedio
             FROM employee_positions ep
             LEFT JOIN LATERAL (
               SELECT co.amount FROM employee_compensation co
                WHERE co.employee_id = ep.employee_id
                  AND co.compensation_type = 'BASE_SALARY'
                  AND co.effective_from <= (CURRENT_TIMESTAMP AT TIME ZONE $2)::date
                  AND (co.effective_to IS NULL
                       OR co.effective_to >= (CURRENT_TIMESTAMP AT TIME ZONE $2)::date)
                ORDER BY co.effective_from DESC LIMIT 1
             ) sueldo ON true
            WHERE ep.position_id = p.id AND ep.end_date IS NULL
         ) g ON true
        WHERE p.store_id = $1
        ORDER BY p.is_active DESC, d.name NULLS LAST, p.name`,
      [store.id, store.timezone],
    );

    return rows.map((row) => ({
      uuid: row.uuid as string,
      name: row.name as string,
      description: row.description,
      departmentName: row.department_name,
      departmentUuid: row.department_uuid,
      isActive: Boolean(row.is_active),
      employeeCount: Number(row.gente),
      averageSalary: row.promedio === null ? null : money(num(row.promedio)),
    }));
  }

  async leaveTypes(
    scope: TenantScope,
    storeUuid?: string,
  ): Promise<LeaveTypeRow[]> {
    const store = await this.storeInfo(scope, storeUuid);
    const rows: Row[] = await this.dataSource.query(
      `SELECT t.uuid::text AS uuid, t.name, t.description, t.is_paid,
              t.requires_approval, t.is_active,
              coalesce(uso.total, 0)::text AS usos,
              coalesce(uso.dias, 0)::text AS dias
         FROM employee_leave_types t
         LEFT JOIN LATERAL (
           SELECT count(*) AS total,
                  sum(l.end_date - l.start_date + 1) AS dias
             FROM employee_leaves l
            WHERE l.leave_type_id = t.id AND l.status = 'APPROVED'
         ) uso ON true
        WHERE t.store_id = $1
        ORDER BY t.is_active DESC, t.name`,
      [store.id],
    );

    return rows.map((row) => ({
      uuid: row.uuid as string,
      name: row.name as string,
      description: row.description,
      isPaid: Boolean(row.is_paid),
      requiresApproval: Boolean(row.requires_approval),
      isActive: Boolean(row.is_active),
      usageCount: Number(row.usos),
      dayCount: Number(row.dias),
    }));
  }

  // ─── Ayudas ───────────────────────────────────────────────────────────────

  private order(order?: EmployeeOrder): string {
    if (order === EmployeeOrder.RECENT) return 'hire_date DESC NULLS LAST';
    if (order === EmployeeOrder.TENURE) {
      return 'tenure_months DESC NULLS LAST';
    }
    if (order === EmployeeOrder.SALARY) return 'base_salary DESC NULLS LAST';
    return 'full_name';
  }

  private today(): string {
    return new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }

  private monthStart(): string {
    return `${this.today().slice(0, 7)}-01`;
  }

  private async storeInfo(
    scope: TenantScope,
    storeUuid?: string,
  ): Promise<{ id: number; timezone: string }> {
    if (storeUuid) {
      const [row]: Row[] = await this.dataSource.query(
        `SELECT id::text AS id,
                coalesce(timezone, 'America/Managua') AS timezone
           FROM stores WHERE uuid = $1 AND id = ANY($2::bigint[])`,
        [storeUuid, scope.effectiveStoreIds],
      );
      if (!row) throw new NotFoundException('Esa tienda no existe.');
      return { id: Number(row.id), timezone: row.timezone as string };
    }

    const [first] = scope.effectiveStoreIds;
    if (first === undefined) {
      throw new NotFoundException('No hay una tienda asignada a esta cuenta.');
    }
    const [row]: Row[] = await this.dataSource.query(
      `SELECT coalesce(timezone, 'America/Managua') AS timezone
         FROM stores WHERE id = $1`,
      [first],
    );
    return {
      id: first,
      timezone: (row?.timezone as string) ?? 'America/Managua',
    };
  }
}
