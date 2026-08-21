import { Employee } from '../../../employees/entities/employee.entity';
import { EmployeeLeaveType } from '../../../employees/entities/employee-leave-type.entity';
import { Department } from '../../../employees/entities/department.entity';
import { Position } from '../../../employees/entities/position.entity';
import { EmployeesWriteService } from '../../../employees/services/employees-write.service';
import { UserTenant } from '../../../users/entities/user-tenant.entity';
import { User } from '../../../users/entities/user.entity';
import { UsersService } from '../../../users/services/users.service';
import {
  CompensationType,
  ContractType,
  EmployeeStatus,
} from '../../../utils/enums';
import { DEMO, DEPARTMENTS, LEAVE_TYPES, POSITIONS, STAFF } from './data';
import { DemoContext, daysAgo, today } from './context';
import { TenantScope } from '../../../common/tenant/tenant-scope';

/**
 * El personal: áreas, cargos, clases de permiso y cuatro personas.
 *
 * **Quien vende necesita cuenta propia.** No es un adorno de la demo: la
 * comisión se atribuye por `employee_users` —qué ficha de empleado corresponde
 * al usuario que registró la venta— porque el punto de venta todavía no elige
 * vendedor. Con las tres ventas registradas por el dueño, las tres comisiones
 * serían del dueño y el módulo no enseñaría nada.
 *
 * Por eso los que venden se crean con `UsersService.createSeller`, que monta en
 * una transacción el usuario, su membresía, su acceso a la tienda, su ficha de
 * empleado y el enlace entre las dos. Carla, que trabaja en bodega, va por
 * `saveEmployee`: no todo el que trabaja acá necesita entrar al sistema.
 */

/** Lo que las ventas y las comisiones necesitan saber de cada persona. */
export interface StaffMember {
  key: string;
  name: string;
  employeeUuid: string;
  /** Su alcance, para que venda con su propia cuenta. `null` si no tiene. */
  scope: TenantScope | null;
  userId: number | null;
  /**
   * El uuid de su cuenta de usuario, no el de su ficha.
   *
   * Hacen falta los dos porque el sistema los usa para cosas distintas: el
   * repartidor de una entrega es un **usuario** —alguien que entra al sistema—
   * mientras que quien comisiona es un **empleado**. Confundirlos da "no trabaja
   * en esta tienda" sobre alguien que sí trabaja.
   */
  userUuid: string | null;
}

export interface StaffIndex {
  members: StaffMember[];
  /** Solo los que pueden vender: tienen cuenta y siguen activos. */
  sellers: StaffMember[];
  byKey: Map<string, StaffMember>;
  leaveTypeByName: Map<string, string>;
}

export const seedStaff = async (ctx: DemoContext): Promise<StaffIndex> => {
  const staff = ctx.get(EmployeesWriteService);
  const users = ctx.get(UsersService);

  const departmentRepo = ctx.dataSource.getRepository(Department);
  const positionRepo = ctx.dataSource.getRepository(Position);
  const leaveTypeRepo = ctx.dataSource.getRepository(EmployeeLeaveType);
  const employeeRepo = ctx.dataSource.getRepository(Employee);

  // ─── Áreas, cargos y clases de permiso ────────────────────────────────────

  for (const item of DEPARTMENTS) {
    const exists = await departmentRepo.findOne({
      where: { storeId: ctx.storeId, name: item.name },
    });
    if (exists) continue;
    await staff.saveDepartment(ctx.scope, {
      storeUuid: ctx.storeUuid,
      name: item.name,
      description: item.description,
    });
  }

  const departments = await departmentRepo.find({
    where: { storeId: ctx.storeId },
  });
  const departmentByName = new Map(
    departments.map((row) => [row.name, row.uuid]),
  );

  for (const item of POSITIONS) {
    const exists = await positionRepo.findOne({
      where: { storeId: ctx.storeId, name: item.name },
    });
    if (exists) continue;
    await staff.savePosition(ctx.scope, {
      storeUuid: ctx.storeUuid,
      name: item.name,
      description: item.description,
      departmentUuid: departmentByName.get(item.department),
    });
  }

  const positions = await positionRepo.find({
    where: { storeId: ctx.storeId },
  });
  const positionByName = new Map(positions.map((row) => [row.name, row.uuid]));

  for (const item of LEAVE_TYPES) {
    const exists = await leaveTypeRepo.findOne({
      where: { storeId: ctx.storeId, name: item.name },
    });
    if (exists) continue;
    await staff.saveLeaveType(ctx.scope, {
      storeUuid: ctx.storeUuid,
      name: item.name,
      description: item.description,
      isPaid: item.isPaid,
      requiresApproval: item.requiresApproval,
    });
  }

  const leaveTypes = await leaveTypeRepo.find({
    where: { storeId: ctx.storeId },
  });

  ctx.log(
    'personal',
    `${departments.length} áreas, ${positions.length} cargos, ${leaveTypes.length} clases de permiso`,
  );

  // ─── Las personas ─────────────────────────────────────────────────────────

  const members: StaffMember[] = [];

  for (const person of STAFF) {
    const hireDate = daysAgo(ctx.timezone, person.hiredDaysAgo);
    let employee = await employeeRepo.findOne({
      where: { storeId: ctx.storeId, employeeCode: person.code },
    });

    if (!employee) {
      if (person.hasAccess) {
        // Usuario + membresía + acceso a la tienda + ficha + enlace, en una
        // transacción. Es la misma vía que el alta de vendedores del console.
        await users.createSeller(
          {
            firstname: person.firstname,
            lastname: person.lastname,
            email: person.email,
            password: person.password,
            storeUuid: ctx.storeUuid,
            storeBranchUuid: ctx.branchUuid,
            phone: person.phone,
            employeeCode: person.code,
            identityDocument: person.identityDocument ?? undefined,
          },
          ctx.scope,
          ctx.ownerUserId,
        );
      } else {
        await staff.saveEmployee(
          ctx.scope,
          {
            storeUuid: ctx.storeUuid,
            firstname: person.firstname,
            lastname: person.lastname,
            employeeCode: person.code,
            phone: person.phone,
            branchUuids: [ctx.branchUuid],
          },
          ctx.ownerUserId,
        );
      }

      employee = await employeeRepo.findOneOrFail({
        where: { storeId: ctx.storeId, employeeCode: person.code },
      });

      // El alta de vendedor no pide cargo ni fecha de ingreso, así que se
      // completan aquí por la misma vía que la pantalla de edición.
      await staff.saveEmployee(
        ctx.scope,
        {
          storeUuid: ctx.storeUuid,
          uuid: employee.uuid,
          firstname: person.firstname,
          lastname: person.lastname,
          employeeCode: person.code,
          identityDocument: person.identityDocument ?? undefined,
          phone: person.phone,
          birthDate: person.birthDate ?? undefined,
          hireDate,
          positionUuid: positionByName.get(person.position),
          branchUuids: [ctx.branchUuid],
          // La dirección y a quién avisar: es lo que hace falta el día que pasa
          // algo, y la ficha existe en buena parte para eso.
          ...('address' in person && { address: person.address }),
          ...('emergencyContactName' in person && {
            emergencyContactName: person.emergencyContactName,
            emergencyContactPhone: person.emergencyContactPhone,
          }),
        },
        ctx.ownerUserId,
      );

      // ─── Contrato ─────────────────────────────────────────────────────────
      //
      // Carla se queda sin contrato a propósito: es el aviso de "trabaja sin
      // papel firmado" que la pantalla tiene que dar.
      if (person.contract) {
        const endsIn =
          'contractEndsInDays' in person
            ? person.contractEndsInDays
            : undefined;

        await staff.saveContract(ctx.scope, {
          storeUuid: ctx.storeUuid,
          employeeUuid: employee.uuid,
          contractType: person.contract as ContractType,
          startDate: hireDate,
          endDate:
            endsIn === undefined
              ? undefined
              : daysAgo(ctx.timezone, -Number(endsIn)),
          salary: person.salary,
          currencyCode: DEMO.currencyCode,
          workingHours: 48,
        });
      }

      // ─── Lo que cobra ─────────────────────────────────────────────────────

      await staff.saveCompensation(ctx.scope, {
        storeUuid: ctx.storeUuid,
        employeeUuid: employee.uuid,
        compensationType: CompensationType.BASE_SALARY,
        amount: person.salary,
        currencyCode: DEMO.currencyCode,
        effectiveFrom: hireDate,
      });

      if (person.allowance > 0) {
        await staff.saveCompensation(ctx.scope, {
          storeUuid: ctx.storeUuid,
          employeeUuid: employee.uuid,
          compensationType: CompensationType.ALLOWANCE,
          amount: person.allowance,
          currencyCode: DEMO.currencyCode,
          effectiveFrom: hireDate,
        });
      }

      // ─── Horario ──────────────────────────────────────────────────────────
      //
      // Lunes a sábado de ocho a cinco con una hora de almuerzo, domingo libre.
      // Sin horario ninguna jornada puede marcarse tarde y nada cuenta como
      // hora extra: el sistema no tendría con qué comparar.
      await staff.saveSchedule(ctx.scope, {
        storeUuid: ctx.storeUuid,
        employeeUuid: employee.uuid,
        days: [1, 2, 3, 4, 5, 6, 0].map((dayOfWeek) =>
          dayOfWeek === 0
            ? { dayOfWeek, isDayOff: true }
            : {
                dayOfWeek,
                startTime: '08:00',
                endTime: '17:00',
                breakStartTime: '12:00',
                breakEndTime: '13:00',
                isDayOff: false,
              },
        ),
      });
    }

    // ─── Su alcance, para que venda con su cuenta ───────────────────────────

    let scope: TenantScope | null = null;
    let userId: number | null = null;
    let userUuid: string | null = null;

    if (person.hasAccess) {
      const account = await ctx.dataSource
        .getRepository(User)
        .findOne({ where: { email: person.email } });

      if (account) {
        const membership = await ctx.dataSource
          .getRepository(UserTenant)
          .findOne({ where: { userId: account.id } });

        if (membership) {
          userId = account.id;
          userUuid = account.uuid;
          scope = new TenantScope(
            account.id,
            membership.id,
            [ctx.storeId],
            ctx.storeId,
          );
        }
      }
    }

    members.push({
      key: person.key,
      name: `${person.firstname} ${person.lastname}`,
      employeeUuid: employee.uuid,
      scope,
      userId,
      userUuid,
    });
  }

  ctx.log('personal', `${members.length} personas en el expediente`);

  return {
    members,
    // Dionisio se termina **después** de vender: sus ventas y sus comisiones se
    // quedan, que es justo lo que hay que poder comprobar.
    sellers: members.filter((member) => member.scope !== null),
    byKey: new Map(members.map((member) => [member.key, member])),
    leaveTypeByName: new Map(leaveTypes.map((row) => [row.name, row.uuid])),
  };
};

/**
 * Termina a quien renunció.
 *
 * Va aparte y se llama al final de la siembra, después de las ventas: terminar a
 * alguien **le quita el acceso al sistema**, y sin acceso su usuario no puede
 * abrir caja ni registrar las ventas que le dan sentido a su expediente.
 */
export const terminateLeavers = async (
  ctx: DemoContext,
  index: StaffIndex,
): Promise<number> => {
  const staff = ctx.get(EmployeesWriteService);
  let done = 0;

  for (const person of STAFF) {
    if (!('terminatedDaysAgo' in person)) continue;

    const member = index.byKey.get(person.key);
    if (!member) continue;

    const employee = await ctx.dataSource.getRepository(Employee).findOne({
      where: { storeId: ctx.storeId, employeeCode: person.code },
    });
    if (
      !employee ||
      String(employee.status) === String(EmployeeStatus.TERMINATED)
    ) {
      continue;
    }

    await staff.setStatus(
      ctx.scope,
      {
        storeUuid: ctx.storeUuid,
        employeeUuid: member.employeeUuid,
        status: EmployeeStatus.TERMINATED,
        reason: 'Renunció para poner su propio negocio de herrería.',
        effectiveDate: daysAgo(ctx.timezone, Number(person.terminatedDaysAgo)),
      },
      ctx.ownerUserId,
    );
    done += 1;
  }

  if (done > 0) {
    ctx.log(
      'personal',
      `${done} salieron · se les quitó el acceso y se cerró su contrato`,
    );
  }
  return done;
};

/** Hoy en la zona de la tienda. Se reexporta para que los demás no importen dos. */
export const storeToday = (ctx: DemoContext): string => today(ctx.timezone);
