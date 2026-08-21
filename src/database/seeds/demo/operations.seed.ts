import { Delivery } from '../../../deliveries/entities/delivery.entity';
import { DeliveriesWriteService } from '../../../deliveries/services/deliveries-write.service';
import { EmployeesWriteService } from '../../../employees/services/employees-write.service';
import { Expense } from '../../../expenses/entities/expense.entity';
import { ExpenseCategory } from '../../../expenses/entities/expense-category.entity';
import { ExpensesWriteService } from '../../../expenses/services/expenses-write.service';
import { PaymentMethod } from '../../../sales/entities/payment-method.entity';
import { Sale } from '../../../sales/entities/sale.entity';
import { EmployeeDocumentType } from '../../../utils/enums';
import { CUSTOMERS, EXPENSE_CATEGORIES } from './data';
import { PartnerIndex } from './partners.seed';
import { StaffIndex } from './staff.seed';
import {
  DemoContext,
  daysAgo,
  instantAt,
  makeRandom,
  pickInt,
  requireUuid,
} from './context';

/** El dia del turno que nadie cerro. Lo comparten el bucle y la excepcion. */
const STALE_SHIFT_DAYS_AGO = 2;

/**
 * Lo que pasa alrededor del mostrador: gastos, entregas, asistencia y permisos.
 *
 * Van en un archivo porque los tres son cortos y comparten el mismo patrón —un
 * recorrido de estados sembrado en distintos puntos— y separarlos en tres
 * archivos de setenta líneas no aclararía nada.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Gastos
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Los gastos del mes, cada uno en un punto del recorrido.
 *
 * El alquiler y la luz **ya pagados**; el internet **aprobado sin pagar**; el
 * mantenimiento **esperando aprobación**. Los tres estados a la vez es lo que
 * hace que la pantalla de gastos tenga algo que hacer: con todo pagado, el ciclo
 * de aprobar y pagar no se ve.
 */
export const seedExpenses = async (
  ctx: DemoContext,
  partners: PartnerIndex,
  staff: StaffIndex,
): Promise<number> => {
  const expenses = ctx.get(ExpensesWriteService);
  const categoryRepo = ctx.dataSource.getRepository(ExpenseCategory);

  const already = await ctx.dataSource
    .getRepository(Expense)
    .count({ where: { storeId: ctx.storeId } });
  if (already > 0) {
    ctx.log('gastos', `${already} ya estaban, se salta`);
    return 0;
  }

  for (const item of EXPENSE_CATEGORIES) {
    const exists = await categoryRepo.findOne({
      where: { storeId: ctx.storeId, name: item.name },
    });
    if (exists) continue;
    await expenses.saveCategory(ctx.scope, {
      storeUuid: ctx.storeUuid,
      name: item.name,
    });
  }

  const categories = await categoryRepo.find({
    where: { storeId: ctx.storeId },
  });
  const byName = new Map(categories.map((row) => [row.name, row.uuid]));

  // **Todos los gastos se pagan por transferencia**, y no por gusto: pagar en
  // efectivo exige una caja abierta —la plata sale de la gaveta y tiene que
  // quedar registrada— y los gastos se siembran después de que los turnos del
  // mes están cerrados. Es el guard correcto del servicio. Y en la práctica el
  // alquiler y la luz se pagan por transferencia, no con la plata del mostrador.
  const transfer = await ctx.dataSource
    .getRepository(PaymentMethod)
    .findOneOrFail({ where: { storeId: ctx.storeId, code: 'TRANSFER' } });

  /** Cada gasto con lo que le pasó después de registrarse. */
  const plan: Array<{
    category: string;
    description: string;
    amount: number;
    daysBack: number;
    /** `paid` pagado, `approved` aprobado sin pagar, `draft` esperando. */
    stage: 'paid' | 'approved' | 'draft';
    employee?: string;
  }> = [
    {
      category: 'Alquiler del local',
      description: 'Alquiler del mes',
      amount: 18000,
      daysBack: 26,
      stage: 'paid',
    },
    {
      category: 'Energía eléctrica',
      description: 'Factura de Disnorte',
      amount: 6420.5,
      daysBack: 22,
      stage: 'paid',
    },
    {
      category: 'Agua',
      description: 'Factura de Enacal',
      amount: 780,
      daysBack: 21,
      stage: 'paid',
    },
    {
      category: 'Transporte y combustible',
      description: 'Combustible del repartidor',
      amount: 2400,
      daysBack: 14,
      stage: 'paid',
      employee: 'ana',
    },
    {
      category: 'Internet y teléfono',
      description: 'Internet y teléfono del mes',
      amount: 1650,
      daysBack: 8,
      stage: 'approved',
    },
    {
      category: 'Papelería y limpieza',
      description: 'Rollos de papel para la caja y limpieza',
      amount: 940.75,
      daysBack: 5,
      stage: 'approved',
    },
    {
      category: 'Mantenimiento',
      description: 'Reparación de la cortina metálica',
      amount: 3200,
      daysBack: 2,
      stage: 'draft',
    },
  ];

  let count = 0;
  for (const item of plan) {
    const categoryUuid = byName.get(item.category);
    if (!categoryUuid) continue;

    const uuid = requireUuid(
      await expenses.create(ctx.scope, ctx.ownerUserId, {
        storeUuid: ctx.storeUuid,
        branchUuid: ctx.branchUuid,
        expenseDate: daysAgo(ctx.timezone, item.daysBack),
        dueDate: daysAgo(ctx.timezone, item.daysBack - 15),
        description: item.description,
        ...(item.employee && {
          employeeUuid: staff.byKey.get(item.employee)?.employeeUuid,
        }),
        lines: [
          {
            categoryUuid,
            description: item.description,
            quantity: 1,
            unitAmount: item.amount,
          },
        ],
      }),
      `gasto ${item.description}`,
    );

    if (item.stage !== 'draft') {
      await expenses.approve(ctx.scope, ctx.ownerUserId, uuid);
    }

    if (item.stage === 'paid') {
      await expenses.pay(ctx.scope, ctx.ownerUserId, {
        storeUuid: ctx.storeUuid,
        uuid,
        amount: item.amount,
        paymentMethodUuid: transfer.uuid,
      });
    }

    count += 1;
  }

  ctx.log(
    'gastos',
    `${count}: cuatro pagados, dos aprobados y uno esperando aprobación`,
  );
  return count;
};

// ─────────────────────────────────────────────────────────────────────────────
// Entregas
// ─────────────────────────────────────────────────────────────────────────────

/**
 * El reparto.
 *
 * Tres entregas en tres puntos del recorrido: una **entregada y cobrada**, una
 * **en camino** y una **programada para mañana**. La cobrada contra entrega es la
 * que enseña por qué el módulo existe: la plata la recibe el repartidor, no la
 * caja, y hay que registrarla.
 */
export const seedDeliveries = async (
  ctx: DemoContext,
  partners: PartnerIndex,
  staff: StaffIndex,
): Promise<number> => {
  const deliveries = ctx.get(DeliveriesWriteService);

  const already = await ctx.dataSource
    .getRepository(Delivery)
    .count({ where: { storeId: ctx.storeId } });
  if (already > 0) {
    ctx.log('entregas', `${already} ya estaban, se salta`);
    return 0;
  }

  const cash = await ctx.dataSource.getRepository(PaymentMethod).findOneOrFail({
    where: { storeId: ctx.storeId, code: 'EFECTIVO' },
  });

  // Se enganchan a ventas reales: una entrega sin venta detrás no tiene qué
  // llevar ni a quién cobrarle.
  const sales = await ctx.dataSource.getRepository(Sale).find({
    where: { storeId: ctx.storeId },
    order: { id: 'DESC' },
    take: 3,
  });
  if (sales.length < 3) {
    ctx.log('entregas', 'no hay ventas suficientes, se salta');
    return 0;
  }

  // El repartidor es un **usuario**, no un empleado: el servicio busca a quién
  // pertenece la cuenta que va a llevar el pedido. Carla, que es la de bodega,
  // no tiene cuenta, así que reparte Bayardo — que es lo que pasa en una
  // ferretería de tres personas: lleva el que está libre.
  const courier = staff.byKey.get('bayardo');

  const stages: Array<{
    saleIndex: number;
    customerKey: string;
    scheduledBack: number;
    advance: string[];
    collect: boolean;
  }> = [
    {
      saleIndex: 0,
      customerKey: 'constructora',
      scheduledBack: 3,
      // El recorrido real: se prepara, queda lista, sale y llega.
      advance: ['PREPARING', 'READY', 'IN_TRANSIT', 'DELIVERED'],
      collect: true,
    },
    {
      saleIndex: 1,
      customerKey: 'roberto',
      scheduledBack: 0,
      advance: ['PREPARING', 'READY', 'IN_TRANSIT'],
      collect: false,
    },
    {
      saleIndex: 2,
      customerKey: 'maria',
      // Mañana: la pizarra tiene que enseñar lo que viene, no solo lo que pasó.
      scheduledBack: -1,
      advance: [],
      collect: false,
    },
  ];

  let count = 0;
  for (const stage of stages) {
    const sale = sales[stage.saleIndex];
    const customerUuid = partners.customerByKey.get(stage.customerKey);
    const source = CUSTOMERS.find((item) => item.key === stage.customerKey);
    if (!customerUuid || !source) continue;

    const person = {
      contactName:
        'businessName' in source
          ? source.businessName
          : `${source.firstname} ${source.lastname}`,
      phone: source.phone,
      address: source.address,
      city: source.city,
    };

    const uuid = requireUuid(
      await deliveries.create(ctx.scope, ctx.ownerUserId, {
        storeUuid: ctx.storeUuid,
        branchUuid: ctx.branchUuid,
        saleUuid: sale.uuid,
        customerUuid,
        // La dirección viaja en la entrega y **no se copia de la ficha del
        // cliente**: la obra de hoy no es la de la semana pasada, y el
        // repartidor necesita la de este pedido. El servicio lo exige.
        address: {
          recipientName: person.contactName,
          recipientPhone: person.phone,
          address: person.address,
          city: person.city,
          reference: 'Portón negro, preguntar por el maestro de obra.',
        },
        scheduledAt: instantAt(
          ctx.timezone,
          daysAgo(ctx.timezone, stage.scheduledBack),
          '10:00:00',
        ),
        ...(courier?.userUuid && { courierUuid: courier.userUuid }),
        notes: 'Entregar en la obra, preguntar por el maestro.',
      }),
      `entrega de ${sale.saleNumber}`,
    );

    for (const status of stage.advance) {
      await deliveries.advance(ctx.scope, ctx.ownerUserId, {
        storeUuid: ctx.storeUuid,
        uuid,
        status,
      });
    }

    if (stage.collect) {
      await deliveries.collect(ctx.scope, ctx.ownerUserId, {
        storeUuid: ctx.storeUuid,
        uuid,
        paymentMethodUuid: cash.uuid,
        reference: 'Cobrado contra entrega',
      });
    }

    count += 1;
  }

  ctx.log(
    'entregas',
    `${count}: una entregada y cobrada, una en camino y una programada`,
  );
  return count;
};

// ─────────────────────────────────────────────────────────────────────────────
// Asistencia y permisos
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Las jornadas del mes y tres permisos.
 *
 * **Los fichajes se crean con `adjustAttendance` y no con `checkIn`/`checkOut`.**
 * No es un atajo: `checkIn` sella la hora con `CURRENT_TIMESTAMP` y sólo admite
 * un turno abierto por persona, así que no hay forma de construir un mes de
 * historia con él. `adjustAttendance` existe justamente para corregir jornadas
 * con la hora real, que es lo mismo que hace la siembra.
 *
 * Se deja **un turno abierto de anteayer**, sin salida fichada. Es un error de
 * verdad —esas horas no cuentan mientras siga así— y la pantalla de asistencia
 * existe en buena parte para señalarlo.
 */
export const seedAttendance = async (
  ctx: DemoContext,
  staff: StaffIndex,
): Promise<{ shifts: number; leaves: number }> => {
  const employees = ctx.get(EmployeesWriteService);

  const already = await ctx.dataSource.query<{ total: string }[]>(
    `SELECT count(*)::text AS total
       FROM employee_attendance a
       JOIN employees e ON e.id = a.employee_id
      WHERE e.store_id = $1`,
    [ctx.storeId],
  );
  if (Number(already[0]?.total ?? 0) > 0) {
    ctx.log('asistencia', `${already[0].total} jornadas ya estaban, se salta`);
    return { shifts: 0, leaves: 0 };
  }

  const random = makeRandom(556677);
  let shifts = 0;

  for (const member of staff.members) {
    // Dionisio ya salió: no ficha en el mes corriente.
    if (member.key === 'dionisio') continue;

    for (let back = 20; back >= 1; back -= 1) {
      const date = daysAgo(ctx.timezone, back);
      const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
      if (weekday === 0) continue;

      // A Carla se le deja libre el dia del turno sin cerrar. Si el bucle le crea
      // la jornada cerrada de ese dia, la que se abre despues choca con el
      // indice de turno unico y acaba actualizando la cerrada: la demo decia
      // tener un turno abierto y no lo tenia.
      if (member.key === 'carla' && back === STALE_SHIFT_DAYS_AGO) continue;

      // Una de cada quince no viene, y una de cada ocho llega tarde. Un mes
      // perfecto hace que las columnas de tarde y ausencias no digan nada.
      const roll = random();
      if (roll > 0.94) continue;

      const late = roll > 0.85;
      const checkIn = late
        ? `08:${String(pickInt(random, 25, 55)).padStart(2, '0')}:00`
        : `07:${String(pickInt(random, 45, 59)).padStart(2, '0')}:00`;
      // Uno de cada seis se queda a cerrar: es la hora extra.
      const checkOut = random() > 0.84 ? '19:10:00' : '17:05:00';

      await employees.adjustAttendance(ctx.scope, {
        storeUuid: ctx.storeUuid,
        employeeUuid: member.employeeUuid,
        checkIn: instantAt(ctx.timezone, date, checkIn),
        checkOut: instantAt(ctx.timezone, date, checkOut),
      });
      shifts += 1;
    }
  }

  // El turno que nadie cerró. Va sin salida a propósito.
  const carla = staff.byKey.get('carla');
  if (carla) {
    await employees.adjustAttendance(ctx.scope, {
      storeUuid: ctx.storeUuid,
      employeeUuid: carla.employeeUuid,
      checkIn: instantAt(
        ctx.timezone,
        daysAgo(ctx.timezone, STALE_SHIFT_DAYS_AGO),
        '07:55:00',
      ),
    });
    shifts += 1;
  }

  ctx.log('asistencia', `${shifts} jornadas, una sin cerrar a propósito`);

  // ─── Permisos ─────────────────────────────────────────────────────────────

  const leavePlan: Array<{
    who: string;
    type: string;
    from: number;
    to: number;
    reason: string;
    /** `approve`, `reject` o dejarlo esperando. */
    resolve: 'approve' | 'reject' | null;
  }> = [
    {
      who: 'ana',
      type: 'Enfermedad',
      from: 12,
      to: 11,
      reason: 'Gripe, con constancia del centro de salud.',
      // **No se resuelve, y no es un olvido:** "Enfermedad" está configurada sin
      // autorización previa, así que nace autorizada. Intentar aprobarla otra
      // vez lo rechaza el servicio, con razón: un permiso resuelto no se
      // vuelve a resolver.
      resolve: null,
    },
    {
      // Para la semana que viene: es el que espera respuesta, y el que hace ver
      // que los pendientes no se pueden recortar al rango del encabezado.
      who: 'bayardo',
      type: 'Vacaciones',
      from: -5,
      to: -8,
      reason: 'Viaje familiar a Estelí.',
      resolve: null,
    },
    {
      who: 'carla',
      type: 'Permiso sin goce',
      from: 4,
      to: 4,
      reason: 'Trámite en el INSS.',
      resolve: 'reject',
    },
  ];

  let leaves = 0;
  for (const item of leavePlan) {
    const member = staff.byKey.get(item.who);
    const leaveTypeUuid = staff.leaveTypeByName.get(item.type);
    if (!member || !leaveTypeUuid) continue;

    const uuid = requireUuid(
      await employees.requestLeave(ctx.scope, {
        storeUuid: ctx.storeUuid,
        employeeUuid: member.employeeUuid,
        leaveTypeUuid,
        startDate: daysAgo(ctx.timezone, item.from),
        endDate: daysAgo(ctx.timezone, item.to),
        reason: item.reason,
      }),
      `permiso de ${member.name}`,
    );

    if (item.resolve === 'approve') {
      await employees.resolveLeave(
        ctx.scope,
        uuid,
        true,
        undefined,
        ctx.ownerUserId,
      );
    }
    if (item.resolve === 'reject') {
      await employees.resolveLeave(
        ctx.scope,
        uuid,
        false,
        'Esa semana no hay quién cubra la bodega.',
        ctx.ownerUserId,
      );
    }

    leaves += 1;
  }

  // ─── Un papel que caduca ──────────────────────────────────────────────────
  //
  // A ocho días: entra en la ventana de aviso de treinta y le da algo que decir
  // al contador de papeles por caducar.
  const ana = staff.byKey.get('ana');
  if (ana) {
    await employees.saveDocument(ctx.scope, {
      storeUuid: ctx.storeUuid,
      employeeUuid: ana.employeeUuid,
      documentType: EmployeeDocumentType.IDENTITY,
      name: 'Cédula de identidad',
      fileUrl: 'https://archivos.ejemplo.test/cedula-ana.pdf',
    });

    await employees.saveDocument(ctx.scope, {
      storeUuid: ctx.storeUuid,
      employeeUuid: ana.employeeUuid,
      documentType: EmployeeDocumentType.MEDICAL,
      name: 'Certificado de salud',
      fileUrl: 'https://archivos.ejemplo.test/salud-ana.pdf',
      expiresAt: daysAgo(ctx.timezone, -8),
    });
  }

  ctx.log(
    'permisos',
    `${leaves}: uno autorizado, uno rechazado y uno esperando respuesta`,
  );

  return { shifts, leaves };
};
