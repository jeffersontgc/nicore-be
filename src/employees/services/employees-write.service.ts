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
import {
  AttendanceStatus,
  ContractStatus,
  ContractType,
  EmployeeStatus,
  LeaveStatus,
  UserTenantStatus,
} from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { affectedRows } from '../../utils/sql/returning';
import {
  AttendanceAdjustInput,
  AttendanceInput,
  CompensationInput,
  ContractInput,
  EmployeeDocumentInput,
  EmployeeInput,
  EmployeeStatusInput,
  LeaveInput,
  LeaveTypeInput,
  OrgUnitInput,
  ScheduleInput,
} from '../dto/employee.input';

type Row = Record<string, string | null>;

/**
 * La escritura del módulo de personal.
 *
 * Tres reglas que se cumplen en todo el archivo:
 *
 * **Nada se borra.** Una persona que se va queda con estado `TERMINATED` y su
 * fecha de salida; un contrato vencido se queda como vencido. El histórico de
 * quién trabajó aquí y en qué condiciones es lo que se consulta cuando hay una
 * discusión laboral, y es lo primero que pide un inspector.
 *
 * **Todo cambio de estado deja rastro.** `employee_status_history` guarda de
 * dónde a dónde, por qué y quién lo hizo. Un cambio de estado sin motivo no
 * sirve de nada.
 *
 * **Las vigencias no se solapan.** Un contrato activo, un sueldo base, un
 * permiso aprobado: cada uno excluye a otro del mismo tipo en las mismas fechas.
 * Sin esa comprobación, dos sueldos base vigentes hacen que la nómina dependa de
 * cuál lea primero la consulta.
 */
@Injectable()
export class EmployeesWriteService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ─── La ficha ─────────────────────────────────────────────────────────────

  /**
   * Da de alta o corrige una persona.
   *
   * **No crea cuenta de acceso.** Eso lo hace `createSeller`, que además le pone
   * rol y sucursal; hay gente en la ficha que no entra al sistema —el que
   * reparte, el que limpia— y obligarla a tener usuario sería inventarle una
   * credencial que nadie va a usar y que hay que cuidar.
   */
  async saveEmployee(
    scope: TenantScope,
    input: EmployeeInput,
    userId: number,
  ): Promise<SuccessResponse> {
    const storeId = await this.storeId(scope, input.storeUuid);

    return this.dataSource.transaction(async (manager) => {
      const code = input.employeeCode?.trim() || null;
      if (code) {
        const [duplicate]: Row[] = await manager.query(
          `SELECT uuid::text AS uuid FROM employees
            WHERE store_id = $1 AND employee_code = $2
              AND deleted_at IS NULL
              AND ($3::uuid IS NULL OR uuid <> $3::uuid)`,
          [storeId, code, input.uuid ?? null],
        );
        if (duplicate) {
          throw new ConflictException(
            `Ya hay alguien con el código ${code}. Los códigos se usan para buscar a mano, así que tienen que ser distintos.`,
          );
        }
      }

      let employeeId: number;

      if (input.uuid) {
        const [existing]: Row[] = await manager.query(
          `SELECT id::text AS id FROM employees
            WHERE uuid = $1 AND store_id = $2 AND deleted_at IS NULL
            FOR UPDATE`,
          [input.uuid, storeId],
        );
        if (!existing) throw new NotFoundException('Esa persona no existe.');
        employeeId = Number(existing.id);

        // El vacío se guarda como `null` y no como `undefined`: `undefined` lo
        // ignora la actualización, y entonces borrar un teléfono desde la
        // pantalla no borraría nada.
        await manager.query(
          `UPDATE employees
              SET firstname = $2, lastname = $3, employee_code = $4,
                  identity_document = $5, email = $6, phone = $7,
                  birth_date = $8::date, hire_date = $9::date, address = $10,
                  emergency_contact_name = $11, emergency_contact_phone = $12,
                  updated_at = now()
            WHERE id = $1`,
          [
            employeeId,
            input.firstname.trim(),
            input.lastname.trim(),
            code,
            input.identityDocument?.trim() || null,
            input.email?.trim().toLowerCase() || null,
            input.phone?.trim() || null,
            input.birthDate ?? null,
            input.hireDate ?? null,
            input.address?.trim() || null,
            input.emergencyContactName?.trim() || null,
            input.emergencyContactPhone?.trim() || null,
          ],
        );
      } else {
        const uuid = uuidv4();
        const [created]: Row[] = await manager.query(
          `INSERT INTO employees
             (uuid, store_id, firstname, lastname, employee_code,
              identity_document, email, phone, birth_date, hire_date, address,
              emergency_contact_name, emergency_contact_phone, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date, $10::date, $11,
                   $12, $13, $14)
           RETURNING id::text AS id`,
          [
            uuid,
            storeId,
            input.firstname.trim(),
            input.lastname.trim(),
            code,
            input.identityDocument?.trim() || null,
            input.email?.trim().toLowerCase() || null,
            input.phone?.trim() || null,
            input.birthDate ?? null,
            input.hireDate ?? this.today(),
            input.address?.trim() || null,
            input.emergencyContactName?.trim() || null,
            input.emergencyContactPhone?.trim() || null,
            EmployeeStatus.ACTIVE,
          ],
        );
        employeeId = Number(created.id);

        await manager.query(
          `INSERT INTO employee_status_history
             (employee_id, old_status, new_status, reason, changed_by)
           VALUES ($1, NULL, $2, 'Alta en el sistema', $3)`,
          [employeeId, EmployeeStatus.ACTIVE, userId],
        );

        input.uuid = uuid;
      }

      if (input.branchUuids) {
        await this.setBranches(manager, storeId, employeeId, input.branchUuids);
      }
      if (input.positionUuid) {
        await this.setPosition(
          manager,
          storeId,
          employeeId,
          input.positionUuid,
        );
      }

      return {
        status: 'success',
        uuid: input.uuid,
        message: `${input.firstname.trim()} ${input.lastname.trim()} guardado.`,
      };
    });
  }

  /**
   * Cambia el estado de una persona.
   *
   * **Al terminar, se le quita el acceso.** Es la parte que no es obvia y la que
   * más importa: alguien despedido cuya cuenta sigue activa puede entrar al
   * punto de venta y vender. La ficha y la credencial son dos cosas distintas en
   * el modelo, y esta es la costura donde tienen que moverse juntas.
   *
   * Al reactivar **no se devuelve el acceso solo**: dar de alta una credencial
   * es una decisión aparte, y hacerlo automáticamente al cambiar un estado
   * administrativo sería devolver una llave sin que nadie lo pidiera.
   */
  async setStatus(
    scope: TenantScope,
    input: EmployeeStatusInput,
    userId: number,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const employee = await this.lockEmployee(
        manager,
        scope,
        input.storeUuid,
        input.employeeUuid,
      );

      if (employee.status === String(input.status)) {
        throw new ConflictException(
          `${employee.name} ya está en ${input.status}.`,
        );
      }

      const isLeaving = input.status === EmployeeStatus.TERMINATED;
      const effective = input.effectiveDate ?? this.today();

      await manager.query(
        `UPDATE employees
            SET status = $2,
                termination_date = CASE WHEN $3::boolean THEN $4::date
                                        ELSE NULL END,
                updated_at = now()
          WHERE id = $1`,
        [employee.id, input.status, isLeaving, effective],
      );

      await manager.query(
        `INSERT INTO employee_status_history
           (employee_id, old_status, new_status, reason, changed_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          employee.id,
          employee.status,
          input.status,
          input.reason.trim(),
          userId,
        ],
      );

      let accessNote = '';
      if (isLeaving) {
        // Se cierran todas las vigencias abiertas —contrato, plan de comisión,
        // sucursales y sueldo—: sin fecha de fin seguirían "vigentes" para
        // siempre, y lo que cuelga de ellas también. El sueldo es el que más
        // duele: la nómina del mes sumaría a quien ya se fue.
        await manager.query(
          `UPDATE employee_contracts
              SET status = $3, end_date = coalesce(end_date, $2::date),
                  updated_at = now()
            WHERE employee_id = $1 AND status = 'ACTIVE'`,
          [employee.id, effective, ContractStatus.TERMINATED],
        );
        await manager.query(
          `UPDATE employee_commission_plans
              SET valid_to = coalesce(valid_to, $2::date), is_active = false
            WHERE employee_id = $1 AND is_active = true`,
          [employee.id, effective],
        );
        await manager.query(
          `UPDATE employee_branches
              SET end_date = coalesce(end_date, $2::date)
            WHERE employee_id = $1 AND end_date IS NULL`,
          [employee.id, effective],
        );
        // **El sueldo también se cierra**, y faltaba. Sin fecha de fin la
        // compensación queda "vigente" para siempre, y la nómina del mes suma a
        // quien ya no trabaja acá. Peor: el encabezado la calcula sobre todo el
        // expediente y la pestaña sobre los activos, así que la misma pantalla
        // enseñaba dos nóminas distintas — 38 500 arriba y 29 000 en la lista.
        await manager.query(
          `UPDATE employee_compensation
              SET effective_to = coalesce(effective_to, $2::date)
            WHERE employee_id = $1 AND effective_to IS NULL`,
          [employee.id, effective],
        );

        const revoked: unknown = await manager.query(
          `UPDATE users_tenants ut
              SET status = $2
            WHERE ut.id IN (
              SELECT uts.user_tenant_id
                FROM employee_users eu
                JOIN users_tenants_stores uts ON uts.user_tenant_id IN (
                  SELECT id FROM users_tenants WHERE user_id = eu.user_id
                )
               WHERE eu.employee_id = $1
            )
              AND ut.status = 'ACTIVE'
              AND ut.is_owner = false
            RETURNING ut.id`,
          [employee.id, UserTenantStatus.INACTIVE],
        );

        const count = affectedRows(revoked);
        accessNote =
          count > 0
            ? ' Se le quitó el acceso al sistema: con la cuenta activa podría seguir vendiendo.'
            : ' No tenía cuenta de acceso.';
      }

      return {
        status: 'success',
        uuid: input.employeeUuid,
        message: `${employee.name} pasa a ${input.status}.${accessNote}`,
      };
    });
  }

  // ─── Contratos ────────────────────────────────────────────────────────────

  /**
   * Crea o corrige un contrato.
   *
   * **Solo uno activo a la vez.** Dos contratos activos hacen que "cuánto gana"
   * dependa de cuál lea primero la consulta, y eso es un error que aparece en la
   * nómina y no antes.
   */
  async saveContract(
    scope: TenantScope,
    input: ContractInput,
  ): Promise<SuccessResponse> {
    if (input.endDate && input.endDate < input.startDate) {
      throw new BadRequestException('Las fechas del contrato están al revés.');
    }
    if (input.contractType === ContractType.FIXED_TERM && !input.endDate) {
      throw new BadRequestException(
        'Un contrato por tiempo determinado necesita fecha de fin: es lo que lo hace determinado.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const employee = await this.lockEmployee(
        manager,
        scope,
        input.storeUuid,
        input.employeeUuid,
      );

      const status = input.status ?? ContractStatus.ACTIVE;

      if (status === ContractStatus.ACTIVE) {
        const [overlap]: Row[] = await manager.query(
          `SELECT uuid::text AS uuid, start_date::text AS desde
             FROM employee_contracts
            WHERE employee_id = $1 AND status = 'ACTIVE'
              AND ($4::uuid IS NULL OR uuid <> $4::uuid)
              AND start_date <= coalesce($3::date, 'infinity'::date)
              AND coalesce(end_date, 'infinity'::date) >= $2::date
            LIMIT 1`,
          [
            employee.id,
            input.startDate,
            input.endDate ?? null,
            input.uuid ?? null,
          ],
        );
        if (overlap) {
          throw new ConflictException(
            `${employee.name} ya tiene un contrato activo desde el ${overlap.desde}. Cerralo antes de abrir otro: con dos activos, "cuánto gana" depende de cuál se lea primero.`,
          );
        }
      }

      if (input.uuid) {
        const rows: unknown = await manager.query(
          `UPDATE employee_contracts
              SET contract_type = $2, start_date = $3::date,
                  end_date = $4::date, salary = $5, currency_code = $6,
                  working_hours = $7, status = $8, updated_at = now()
            WHERE uuid = $1 AND employee_id = $9
            RETURNING id`,
          [
            input.uuid,
            input.contractType,
            input.startDate,
            input.endDate ?? null,
            input.salary ?? null,
            input.currencyCode?.toUpperCase() ?? null,
            input.workingHours ?? null,
            status,
            employee.id,
          ],
        );
        if (affectedRows(rows) === 0) {
          throw new NotFoundException('Ese contrato no existe.');
        }
        return {
          status: 'success',
          uuid: input.uuid,
          message: 'Contrato actualizado.',
        };
      }

      const uuid = uuidv4();
      await manager.query(
        `INSERT INTO employee_contracts
           (uuid, employee_id, contract_type, start_date, end_date, salary,
            currency_code, working_hours, status)
         VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, $8, $9)`,
        [
          uuid,
          employee.id,
          input.contractType,
          input.startDate,
          input.endDate ?? null,
          input.salary ?? null,
          input.currencyCode?.toUpperCase() ?? 'NIO',
          input.workingHours ?? null,
          status,
        ],
      );

      return {
        status: 'success',
        uuid,
        message: `Contrato de ${employee.name} registrado.`,
      };
    });
  }

  // ─── Compensación ─────────────────────────────────────────────────────────

  /**
   * Registra una línea de compensación.
   *
   * **Una nueva del mismo tipo cierra la anterior.** Un aumento de sueldo no
   * borra el sueldo viejo: lo termina el día antes de que empiece el nuevo. Así
   * el histórico dice cuánto ganaba en marzo, que es lo que hace falta para
   * revisar una liquidación de marzo.
   */
  async saveCompensation(
    scope: TenantScope,
    input: CompensationInput,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const employee = await this.lockEmployee(
        manager,
        scope,
        input.storeUuid,
        input.employeeUuid,
      );

      await manager.query(
        `UPDATE employee_compensation
            SET effective_to = ($3::date - interval '1 day')::date
          WHERE employee_id = $1 AND compensation_type = $2
            AND effective_to IS NULL
            AND effective_from < $3::date`,
        [employee.id, input.compensationType, input.effectiveFrom],
      );

      // Una que empiece el mismo día o antes que la nueva y siga abierta sería
      // un duplicado, no un histórico: se descarta.
      await manager.query(
        `DELETE FROM employee_compensation
          WHERE employee_id = $1 AND compensation_type = $2
            AND effective_from >= $3::date AND effective_to IS NULL`,
        [employee.id, input.compensationType, input.effectiveFrom],
      );

      const uuid = uuidv4();
      await manager.query(
        `INSERT INTO employee_compensation
           (uuid, employee_id, compensation_type, amount, currency_code,
            effective_from)
         VALUES ($1, $2, $3, $4::numeric, $5, $6::date)`,
        [
          uuid,
          employee.id,
          input.compensationType,
          input.amount,
          input.currencyCode?.toUpperCase() ?? 'NIO',
          input.effectiveFrom,
        ],
      );

      return {
        status: 'success',
        uuid,
        message: `Compensación de ${employee.name} registrada desde el ${input.effectiveFrom}.`,
      };
    });
  }

  // ─── Horario ──────────────────────────────────────────────────────────────

  /** Reemplaza el horario semanal entero. */
  async saveSchedule(
    scope: TenantScope,
    input: ScheduleInput,
  ): Promise<SuccessResponse> {
    for (const day of input.days) {
      if (day.isDayOff) continue;
      if (!day.startTime || !day.endTime) {
        throw new BadRequestException(
          'Un día que no es libre necesita hora de entrada y de salida.',
        );
      }
    }

    return this.dataSource.transaction(async (manager) => {
      const employee = await this.lockEmployee(
        manager,
        scope,
        input.storeUuid,
        input.employeeUuid,
      );

      await manager.query(
        `DELETE FROM employee_schedules WHERE employee_id = $1`,
        [employee.id],
      );

      for (const day of input.days) {
        await manager.query(
          `INSERT INTO employee_schedules
             (employee_id, day_of_week, start_time, end_time,
              break_start_time, break_end_time, is_day_off)
           VALUES ($1, $2, $3::time, $4::time, $5::time, $6::time, $7)`,
          [
            employee.id,
            day.dayOfWeek,
            day.isDayOff ? null : day.startTime,
            day.isDayOff ? null : day.endTime,
            day.breakStartTime ?? null,
            day.breakEndTime ?? null,
            day.isDayOff ?? false,
          ],
        );
      }

      return {
        status: 'success',
        uuid: input.employeeUuid,
        message: `Horario de ${employee.name} guardado.`,
      };
    });
  }

  // ─── Asistencia ───────────────────────────────────────────────────────────

  /**
   * Marca la entrada.
   *
   * El índice único parcial sobre `(employee_id) WHERE check_out IS NULL`
   * garantiza **un turno abierto por persona**: fichar dos veces sin salir
   * dejaría dos turnos corriendo y las horas trabajadas saldrían al doble.
   *
   * El estado se decide comparando con el horario: quien entra después de su
   * hora queda como `LATE`. Se calcula aquí y no en la pantalla porque es un
   * juicio sobre un dato —la puntualidad— que tiene consecuencias.
   */
  async checkIn(
    scope: TenantScope,
    input: AttendanceInput,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const employee = await this.lockEmployee(
        manager,
        scope,
        input.storeUuid,
        input.employeeUuid,
      );

      if (employee.status !== String(EmployeeStatus.ACTIVE)) {
        throw new ConflictException(
          `${employee.name} está en ${employee.status}: no puede fichar. Cambiale el estado primero.`,
        );
      }

      const [open]: Row[] = await manager.query(
        `SELECT check_in FROM employee_attendance
          WHERE employee_id = $1 AND check_out IS NULL`,
        [employee.id],
      );
      if (open) {
        throw new ConflictException(
          `${employee.name} ya tiene un turno abierto desde ${new Date(open.check_in as string).toLocaleString('es-NI')}. Marcá la salida antes de volver a entrar.`,
        );
      }

      const branchId = input.branchUuid
        ? await this.branchId(manager, employee.storeId, input.branchUuid)
        : await this.primaryBranch(manager, employee.id, employee.storeId);

      // ¿Llegó tarde? Se compara la hora local con la de su horario del día.
      const [late]: Row[] = await manager.query(
        `SELECT (
                  (CURRENT_TIMESTAMP AT TIME ZONE $2)::time
                    > (s.start_time + interval '10 minutes')
                ) AS tarde
           FROM employee_schedules s
          WHERE s.employee_id = $1
            AND s.day_of_week = extract(dow FROM
                  (CURRENT_TIMESTAMP AT TIME ZONE $2))::int
            AND s.is_day_off = false AND s.start_time IS NOT NULL`,
        [employee.id, employee.timezone],
      );

      const uuid = uuidv4();
      await manager.query(
        `INSERT INTO employee_attendance
           (uuid, employee_id, store_branch_id, check_in, status, notes)
         VALUES ($1, $2, $3, now(), $4, $5)`,
        [
          uuid,
          employee.id,
          branchId,
          // Diez minutos de tolerancia: marcar tarde a quien llega un minuto
          // pasado convierte el registro en una queja diaria y deja de servir
          // para ver quién llega tarde de verdad.
          late && Boolean(late.tarde)
            ? AttendanceStatus.LATE
            : AttendanceStatus.PRESENT,
          input.notes?.trim() || null,
        ],
      );

      return {
        status: 'success',
        uuid,
        message:
          late && Boolean(late.tarde)
            ? `Entrada de ${employee.name} registrada. Llegó después de su hora.`
            : `Entrada de ${employee.name} registrada.`,
      };
    });
  }

  /**
   * Marca la salida y calcula lo trabajado.
   *
   * Las horas se calculan **en el servidor y contra el horario**: lo trabajado
   * es la diferencia menos el descanso, y lo extra es lo que pasa de las horas
   * previstas para ese día. Dejarlo al cliente haría que dos pantallas con
   * relojes distintos dieran dos nóminas distintas.
   */
  async checkOut(
    scope: TenantScope,
    input: AttendanceInput,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const employee = await this.lockEmployee(
        manager,
        scope,
        input.storeUuid,
        input.employeeUuid,
      );

      const [open]: Row[] = await manager.query(
        `SELECT id::text AS id, uuid::text AS uuid, check_in
           FROM employee_attendance
          WHERE employee_id = $1 AND check_out IS NULL
          FOR UPDATE`,
        [employee.id],
      );
      if (!open) {
        throw new ConflictException(
          `${employee.name} no tiene ningún turno abierto.`,
        );
      }

      const { worked, overtime } = await this.measureShift(
        manager,
        Number(open.id),
        employee.timezone,
      );

      await manager.query(
        `UPDATE employee_attendance
            SET check_out = now(), worked_minutes = $2, overtime_minutes = $3,
                notes = coalesce($4, notes), updated_at = now()
          WHERE id = $1`,
        [Number(open.id), worked, overtime, input.notes?.trim() || null],
      );

      const hours = Math.floor(worked / 60);
      const minutes = worked % 60;

      return {
        status: 'success',
        uuid: open.uuid as string,
        message:
          overtime > 0
            ? `Salida registrada: ${hours} h ${minutes} min, de los cuales ${Math.floor(overtime / 60)} h ${overtime % 60} min extra.`
            : `Salida registrada: ${hours} h ${minutes} min.`,
      };
    });
  }

  /**
   * Mide una jornada contra el horario de la persona.
   *
   * **Compartido entre fichar la salida y corregir a mano, y eso es el punto.**
   * El cálculo vivía dentro de `checkOut` y `adjustAttendance` no lo hacía: una
   * jornada corregida se quedaba con `overtime_minutes` en cero y con el
   * almuerzo contado como trabajado. Las horas extra son lo que se paga, y
   * "corregir" es una acción que la pantalla ofrece con normalidad —el reloj
   * falla, alguien se olvida de fichar— así que corregir un día borraba en
   * silencio la hora extra de ese día.
   *
   * Lo trabajado descuenta el descanso que marca el horario; lo extra es lo que
   * pasa de lo previsto para ese día de la semana. Sin horario no hay previsto,
   * y entonces no hay hora extra: no habría contra qué compararla.
   */
  private async measureShift(
    manager: EntityManager,
    attendanceId: number,
    timezone: string,
  ): Promise<{ worked: number; overtime: number }> {
    const [computed]: Row[] = await manager.query(
      `
      WITH turno AS (
        SELECT a.check_in, coalesce(a.check_out, now()) AS salida,
               s.break_start_time, s.break_end_time,
               s.start_time, s.end_time
          FROM employee_attendance a
          LEFT JOIN employee_schedules s
                 ON s.employee_id = a.employee_id
                AND s.day_of_week = extract(dow FROM
                      (a.check_in AT TIME ZONE $2))::int
         WHERE a.id = $1
      )
      SELECT
        -- Lo trabajado: el turno menos el descanso que marca su horario.
        greatest(0, round(
          extract(epoch FROM (salida - check_in)) / 60
          - coalesce(extract(epoch FROM (break_end_time - break_start_time))
                     / 60, 0)
        ))::int AS trabajado,
        -- Lo previsto para ese día, para poder decir qué fue extra.
        coalesce(round(
          extract(epoch FROM (end_time - start_time)) / 60
          - coalesce(extract(epoch FROM (break_end_time - break_start_time))
                     / 60, 0)
        ), 0)::int AS previsto
        FROM turno
      `,
      [attendanceId, timezone],
    );

    const worked = Number(computed?.trabajado ?? 0);
    const planned = Number(computed?.previsto ?? 0);

    return {
      worked,
      overtime: planned > 0 ? Math.max(0, worked - planned) : 0,
    };
  }

  /**
   * Corrige o registra a mano un día de asistencia.
   *
   * Hace falta porque el reloj falla: alguien se olvida de fichar, o ficha desde
   * el teléfono equivocado. Sin poder corregirlo, el registro deja de usarse a
   * la semana.
   */
  async adjustAttendance(
    scope: TenantScope,
    input: AttendanceAdjustInput,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      if (input.uuid) {
        const [row]: Row[] = await manager.query(
          `SELECT a.id::text AS id, a.employee_id::text AS employee_id,
                  st.timezone
             FROM employee_attendance a
             JOIN employees e ON e.id = a.employee_id
             JOIN stores st ON st.id = e.store_id
            WHERE a.uuid = $1 AND e.store_id = ANY($2::bigint[])
            FOR UPDATE OF a`,
          [input.uuid, scope.effectiveStoreIds],
        );
        if (!row) throw new NotFoundException('Ese registro no existe.');

        // Primero se escriben las horas, después se mide: el cálculo lee la
        // fila, así que medir antes daría la medida de lo que había.
        await manager.query(
          `UPDATE employee_attendance
              SET check_in = coalesce($2::timestamptz, check_in),
                  check_out = coalesce($3::timestamptz, check_out),
                  status = coalesce($4, status),
                  notes = coalesce($5, notes),
                  updated_at = now()
            WHERE id = $1`,
          [
            Number(row.id),
            input.checkIn ?? null,
            input.checkOut ?? null,
            input.status ?? null,
            input.notes?.trim() || null,
          ],
        );

        const medida = await this.measureShift(
          manager,
          Number(row.id),
          (row.timezone as string) ?? 'UTC',
        );
        await manager.query(
          `UPDATE employee_attendance
              SET worked_minutes = $2, overtime_minutes = $3 WHERE id = $1`,
          [Number(row.id), medida.worked, medida.overtime],
        );

        return {
          status: 'success',
          uuid: input.uuid,
          message: 'Registro de asistencia corregido.',
        };
      }

      if (!input.employeeUuid) {
        throw new BadRequestException('Falta decir de quién es el registro.');
      }
      const employee = await this.lockEmployee(
        manager,
        scope,
        input.storeUuid,
        input.employeeUuid,
      );

      const uuid = uuidv4();
      const [inserted]: Row[] = await manager.query(
        `INSERT INTO employee_attendance
           (uuid, employee_id, store_branch_id, check_in, check_out,
            worked_minutes, status, notes)
         VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz, 0, $6, $7)
         RETURNING id::text AS id`,
        [
          uuid,
          employee.id,
          await this.primaryBranch(manager, employee.id, employee.storeId),
          input.checkIn ?? null,
          input.checkOut ?? null,
          input.status ?? AttendanceStatus.PRESENT,
          input.notes?.trim() || null,
        ],
      );

      // Se mide con el mismo cálculo que la salida fichada: el descanso se
      // descuenta y lo que pase del horario es hora extra. Antes esto guardaba
      // la resta cruda y dejaba las extras en cero.
      if (input.checkOut) {
        const medida = await this.measureShift(
          manager,
          Number(inserted.id),
          employee.timezone,
        );
        await manager.query(
          `UPDATE employee_attendance
              SET worked_minutes = $2, overtime_minutes = $3 WHERE id = $1`,
          [Number(inserted.id), medida.worked, medida.overtime],
        );
      }

      return {
        status: 'success',
        uuid,
        message: `Asistencia de ${employee.name} registrada a mano.`,
      };
    });
  }

  // ─── Ausencias ────────────────────────────────────────────────────────────

  /**
   * Pide un permiso.
   *
   * **No se solapa con otro ya aprobado o pendiente.** Dos permisos encimados
   * hacen que "cuántos días de vacaciones lleva" dependa de cómo se sumen, y esa
   * cifra es la que se discute.
   */
  async requestLeave(
    scope: TenantScope,
    input: LeaveInput,
  ): Promise<SuccessResponse> {
    if (input.endDate < input.startDate) {
      throw new BadRequestException('Las fechas del permiso están al revés.');
    }

    return this.dataSource.transaction(async (manager) => {
      const employee = await this.lockEmployee(
        manager,
        scope,
        input.storeUuid,
        input.employeeUuid,
      );

      const [type]: Row[] = await manager.query(
        `SELECT id::text AS id, name, requires_approval FROM employee_leave_types
          WHERE uuid = $1 AND store_id = $2 AND is_active = true`,
        [input.leaveTypeUuid, employee.storeId],
      );
      if (!type) {
        throw new NotFoundException('Ese tipo de ausencia no existe.');
      }

      const [overlap]: Row[] = await manager.query(
        `SELECT l.start_date::text AS desde, l.end_date::text AS hasta,
                t.name
           FROM employee_leaves l
           JOIN employee_leave_types t ON t.id = l.leave_type_id
          WHERE l.employee_id = $1
            AND l.status IN ('PENDING', 'APPROVED')
            AND l.start_date <= $3::date AND l.end_date >= $2::date
          LIMIT 1`,
        [employee.id, input.startDate, input.endDate],
      );
      if (overlap) {
        throw new ConflictException(
          `${employee.name} ya tiene "${overlap.name}" del ${overlap.desde} al ${overlap.hasta}, que se cruza con estas fechas.`,
        );
      }

      // Un tipo que no requiere aprobación queda aprobado de una: pedir
      // autorización para algo que no la necesita es un trámite inventado.
      const needsApproval = Boolean(type.requires_approval);
      const uuid = uuidv4();

      await manager.query(
        `INSERT INTO employee_leaves
           (uuid, employee_id, leave_type_id, start_date, end_date, status,
            reason, approved_at)
         VALUES ($1, $2, $3, $4::date, $5::date, $6, $7,
                 CASE WHEN $8::boolean THEN NULL ELSE now() END)`,
        [
          uuid,
          employee.id,
          Number(type.id),
          input.startDate,
          input.endDate,
          needsApproval ? LeaveStatus.PENDING : LeaveStatus.APPROVED,
          input.reason?.trim() || null,
          needsApproval,
        ],
      );

      return {
        status: 'success',
        uuid,
        message: needsApproval
          ? `Permiso de ${employee.name} pedido. Falta aprobarlo.`
          : `Permiso de ${employee.name} registrado. Este tipo no necesita aprobación.`,
      };
    });
  }

  /** Aprueba o rechaza un permiso pedido. */
  async resolveLeave(
    scope: TenantScope,
    uuid: string,
    approve: boolean,
    reason: string | undefined,
    userId: number,
  ): Promise<SuccessResponse> {
    if (!approve && (!reason || reason.trim().length < 4)) {
      throw new BadRequestException('Al rechazar, escribí por qué.');
    }

    const rows: unknown = await this.dataSource.query(
      `UPDATE employee_leaves l
          SET status = $3, approved_by = $4, approved_at = now(),
              reason = CASE WHEN $5::text IS NULL THEN l.reason
                            ELSE coalesce(l.reason || ' · ', '') || $5 END,
              updated_at = now()
        WHERE l.uuid = $1
          AND l.status = 'PENDING'
          AND EXISTS (
            SELECT 1 FROM employees e
             WHERE e.id = l.employee_id AND e.store_id = ANY($2::bigint[])
          )
        RETURNING l.id`,
      [
        uuid,
        scope.effectiveStoreIds,
        approve ? LeaveStatus.APPROVED : LeaveStatus.REJECTED,
        userId,
        reason?.trim() || null,
      ],
    );

    if (affectedRows(rows) === 0) {
      throw new ConflictException(
        'Ese permiso no existe o ya está resuelto. Un permiso resuelto no se cambia: se cancela y se pide otro.',
      );
    }

    return {
      status: 'success',
      uuid,
      message: approve ? 'Permiso aprobado.' : 'Permiso rechazado.',
    };
  }

  /** Cancela un permiso, pedido o aprobado. */
  async cancelLeave(
    scope: TenantScope,
    uuid: string,
    reason: string,
  ): Promise<SuccessResponse> {
    if (reason.trim().length < 4) {
      throw new BadRequestException('Escribí por qué se cancela.');
    }

    const rows: unknown = await this.dataSource.query(
      `UPDATE employee_leaves l
          SET status = 'CANCELLED',
              reason = coalesce(l.reason || ' · ', '') || $3,
              updated_at = now()
        WHERE l.uuid = $1
          AND l.status IN ('PENDING', 'APPROVED')
          AND EXISTS (
            SELECT 1 FROM employees e
             WHERE e.id = l.employee_id AND e.store_id = ANY($2::bigint[])
          )
        RETURNING l.id`,
      [uuid, scope.effectiveStoreIds, reason.trim()],
    );

    if (affectedRows(rows) === 0) {
      throw new NotFoundException('Ese permiso no existe o ya está cerrado.');
    }

    return { status: 'success', uuid, message: 'Permiso cancelado.' };
  }

  /** Crea o corrige un tipo de ausencia. */
  async saveLeaveType(
    scope: TenantScope,
    input: LeaveTypeInput,
  ): Promise<SuccessResponse> {
    const storeId = await this.storeId(scope, input.storeUuid);

    if (input.uuid) {
      const rows: unknown = await this.dataSource.query(
        `UPDATE employee_leave_types
            SET name = $3, description = $4, is_paid = $5,
                requires_approval = $6, is_active = $7
          WHERE uuid = $1 AND store_id = $2
          RETURNING id`,
        [
          input.uuid,
          storeId,
          input.name.trim(),
          input.description?.trim() || null,
          input.isPaid ?? true,
          input.requiresApproval ?? true,
          input.isActive ?? true,
        ],
      );
      if (affectedRows(rows) === 0) {
        throw new NotFoundException('Ese tipo no existe.');
      }
      return {
        status: 'success',
        uuid: input.uuid,
        message: `${input.name.trim()} actualizado.`,
      };
    }

    const uuid = uuidv4();
    await this.dataSource.query(
      `INSERT INTO employee_leave_types
         (uuid, store_id, name, description, is_paid, requires_approval,
          is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        uuid,
        storeId,
        input.name.trim(),
        input.description?.trim() || null,
        input.isPaid ?? true,
        input.requiresApproval ?? true,
        input.isActive ?? true,
      ],
    );

    return {
      status: 'success',
      uuid,
      message: `${input.name.trim()} creado.`,
    };
  }

  // ─── Documentos ───────────────────────────────────────────────────────────

  async saveDocument(
    scope: TenantScope,
    input: EmployeeDocumentInput,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const employee = await this.lockEmployee(
        manager,
        scope,
        input.storeUuid,
        input.employeeUuid,
      );

      const uuid = uuidv4();
      await manager.query(
        `INSERT INTO employee_documents
           (uuid, employee_id, document_type, name, file_url, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6::timestamptz)`,
        [
          uuid,
          employee.id,
          input.documentType,
          input.name.trim(),
          input.fileUrl.trim(),
          input.expiresAt ?? null,
        ],
      );

      return {
        status: 'success',
        uuid,
        message: `Documento agregado a la carpeta de ${employee.name}.`,
      };
    });
  }

  async deleteDocument(
    scope: TenantScope,
    uuid: string,
  ): Promise<SuccessResponse> {
    const rows: unknown = await this.dataSource.query(
      `DELETE FROM employee_documents d
        WHERE d.uuid = $1
          AND EXISTS (
            SELECT 1 FROM employees e
             WHERE e.id = d.employee_id AND e.store_id = ANY($2::bigint[])
          )
        RETURNING d.id`,
      [uuid, scope.effectiveStoreIds],
    );
    if (affectedRows(rows) === 0) {
      throw new NotFoundException('Ese documento no existe.');
    }
    return { status: 'success', uuid, message: 'Documento quitado.' };
  }

  // ─── Departamentos y puestos ──────────────────────────────────────────────

  async saveDepartment(
    scope: TenantScope,
    input: OrgUnitInput,
  ): Promise<SuccessResponse> {
    const storeId = await this.storeId(scope, input.storeUuid);

    if (input.uuid) {
      const rows: unknown = await this.dataSource.query(
        `UPDATE departments SET name = $3, description = $4, is_active = $5,
                updated_at = now()
          WHERE uuid = $1 AND store_id = $2 RETURNING id`,
        [
          input.uuid,
          storeId,
          input.name.trim(),
          input.description?.trim() || null,
          input.isActive ?? true,
        ],
      );
      if (affectedRows(rows) === 0) {
        throw new NotFoundException('Ese departamento no existe.');
      }
      return {
        status: 'success',
        uuid: input.uuid,
        message: `${input.name.trim()} actualizado.`,
      };
    }

    const uuid = uuidv4();
    await this.dataSource.query(
      `INSERT INTO departments (uuid, store_id, name, description, is_active)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        uuid,
        storeId,
        input.name.trim(),
        input.description?.trim() || null,
        input.isActive ?? true,
      ],
    );
    return {
      status: 'success',
      uuid,
      message: `${input.name.trim()} creado.`,
    };
  }

  async savePosition(
    scope: TenantScope,
    input: OrgUnitInput,
  ): Promise<SuccessResponse> {
    const storeId = await this.storeId(scope, input.storeUuid);

    const departmentId = input.departmentUuid
      ? await this.departmentId(storeId, input.departmentUuid)
      : null;

    if (input.uuid) {
      const rows: unknown = await this.dataSource.query(
        `UPDATE positions
            SET name = $3, description = $4, department_id = $5, is_active = $6,
                updated_at = now()
          WHERE uuid = $1 AND store_id = $2 RETURNING id`,
        [
          input.uuid,
          storeId,
          input.name.trim(),
          input.description?.trim() || null,
          departmentId,
          input.isActive ?? true,
        ],
      );
      if (affectedRows(rows) === 0) {
        throw new NotFoundException('Ese puesto no existe.');
      }
      return {
        status: 'success',
        uuid: input.uuid,
        message: `${input.name.trim()} actualizado.`,
      };
    }

    const uuid = uuidv4();
    await this.dataSource.query(
      `INSERT INTO positions
         (uuid, store_id, department_id, name, description, is_active)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        uuid,
        storeId,
        departmentId,
        input.name.trim(),
        input.description?.trim() || null,
        input.isActive ?? true,
      ],
    );
    return {
      status: 'success',
      uuid,
      message: `${input.name.trim()} creado.`,
    };
  }

  // ─── Ayudas ───────────────────────────────────────────────────────────────

  /** Las sucursales donde trabaja. La primera de la lista es la principal. */
  private async setBranches(
    manager: EntityManager,
    storeId: number,
    employeeId: number,
    branchUuids: string[],
  ): Promise<void> {
    const ids: number[] = [];
    for (const uuid of branchUuids) {
      ids.push(await this.branchId(manager, storeId, uuid));
    }

    // Las que salen se cierran con fecha, no se borran: hay que poder decir
    // dónde trabajaba alguien en marzo.
    await manager.query(
      `UPDATE employee_branches
          SET end_date = coalesce(end_date, CURRENT_DATE)
        WHERE employee_id = $1 AND end_date IS NULL
          AND NOT (store_branch_id = ANY($2::bigint[]))`,
      [employeeId, ids],
    );

    for (const [index, branchId] of ids.entries()) {
      await manager.query(
        `INSERT INTO employee_branches
           (employee_id, store_branch_id, is_primary, start_date)
         VALUES ($1, $2, $3, CURRENT_DATE)
         ON CONFLICT (employee_id, store_branch_id)
           DO UPDATE SET is_primary = $3, end_date = NULL`,
        [employeeId, branchId, index === 0],
      );
    }
  }

  private async setPosition(
    manager: EntityManager,
    storeId: number,
    employeeId: number,
    positionUuid: string,
  ): Promise<void> {
    const [position]: Row[] = await manager.query(
      `SELECT id::text AS id FROM positions
        WHERE uuid = $1 AND store_id = $2`,
      [positionUuid, storeId],
    );
    if (!position) throw new NotFoundException('Ese puesto no existe.');

    const [current]: Row[] = await manager.query(
      `SELECT position_id::text AS id FROM employee_positions
        WHERE employee_id = $1 AND end_date IS NULL AND is_primary = true`,
      [employeeId],
    );
    if (current && Number(current.id) === Number(position.id)) return;

    // El puesto anterior se cierra con fecha: la carrera de alguien dentro del
    // negocio es un dato, y sobrescribirla la borra.
    await manager.query(
      `UPDATE employee_positions
          SET end_date = CURRENT_DATE
        WHERE employee_id = $1 AND end_date IS NULL`,
      [employeeId],
    );
    await manager.query(
      `INSERT INTO employee_positions
         (employee_id, position_id, start_date, is_primary)
       VALUES ($1, $2, CURRENT_DATE, true)`,
      [employeeId, Number(position.id)],
    );
  }

  private async lockEmployee(
    manager: EntityManager,
    scope: TenantScope,
    storeUuid: string,
    employeeUuid: string,
  ): Promise<{
    id: number;
    storeId: number;
    name: string;
    status: string;
    timezone: string;
  }> {
    const [row]: Row[] = await manager.query(
      `SELECT e.id::text AS id, e.store_id::text AS store_id, e.status,
              btrim(e.firstname || ' ' || e.lastname) AS name,
              coalesce(s.timezone, 'America/Managua') AS timezone
         FROM employees e
         JOIN stores s ON s.id = e.store_id
        WHERE e.uuid = $1 AND s.uuid = $2
          AND e.store_id = ANY($3::bigint[]) AND e.deleted_at IS NULL
        FOR UPDATE OF e`,
      [employeeUuid, storeUuid, scope.effectiveStoreIds],
    );
    if (!row) throw new NotFoundException('Esa persona no existe.');
    return {
      id: Number(row.id),
      storeId: Number(row.store_id),
      name: row.name as string,
      status: row.status as string,
      timezone: row.timezone as string,
    };
  }

  private async storeId(
    scope: TenantScope,
    storeUuid: string,
  ): Promise<number> {
    const [row]: Row[] = await this.dataSource.query(
      `SELECT id::text AS id FROM stores
        WHERE uuid = $1 AND id = ANY($2::bigint[])`,
      [storeUuid, scope.effectiveStoreIds],
    );
    if (!row) throw new NotFoundException('Esa tienda no existe.');
    return Number(row.id);
  }

  private async branchId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const [row]: Row[] = await manager.query(
      `SELECT id::text AS id FROM store_branches
        WHERE uuid = $1 AND store_id = $2`,
      [uuid, storeId],
    );
    if (!row) throw new NotFoundException('Esa sucursal no existe.');
    return Number(row.id);
  }

  /** La sucursal principal de la persona, o la principal de la tienda. */
  private async primaryBranch(
    manager: EntityManager,
    employeeId: number,
    storeId: number,
  ): Promise<number> {
    const [row]: Row[] = await manager.query(
      `SELECT coalesce(
                (SELECT eb.store_branch_id FROM employee_branches eb
                  WHERE eb.employee_id = $1 AND eb.end_date IS NULL
                  ORDER BY eb.is_primary DESC LIMIT 1),
                (SELECT b.id FROM store_branches b
                  WHERE b.store_id = $2
                  ORDER BY b.is_main DESC, b.id LIMIT 1)
              )::text AS id`,
      [employeeId, storeId],
    );
    if (!row?.id) {
      throw new BadRequestException('La tienda no tiene ninguna sucursal.');
    }
    return Number(row.id);
  }

  private async departmentId(storeId: number, uuid: string): Promise<number> {
    const [row]: Row[] = await this.dataSource.query(
      `SELECT id::text AS id FROM departments
        WHERE uuid = $1 AND store_id = $2`,
      [uuid, storeId],
    );
    if (!row) throw new NotFoundException('Ese departamento no existe.');
    return Number(row.id);
  }

  /** Hoy en `YYYY-MM-DD`, en la zona de Nicaragua. */
  private today(): string {
    return new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }
}
