/**
 * Auditoría de personal.
 *
 * Se ejecuta con `yarn audit:personal`, **con el servidor levantado**.
 *
 * Lo que se comprueba, y por qué esas cosas y no otras:
 *
 *  1. **El expediente no se borra.** Dar de baja a alguien le quita el acceso
 *     pero conserva su historia. Si al terminar a una persona desapareciera su
 *     asistencia o sus permisos, la nómina del mes pasado dejaría de poder
 *     explicarse.
 *  2. **El flujo de permisos, de punta a punta.** Pedir, autorizar, rechazar.
 *     Rechazar **exige motivo** y el motivo se **añade** al del solicitante en
 *     vez de pisarlo: la fila tiene que conservar las dos mitades de la
 *     conversación.
 *  3. **«Hoy» es hoy en la tienda.** Diecisiete cálculos dependen de la fecha
 *     —antigüedad, días de contrato, papeles por vencer, quién está fichado—.
 *     En UTC, «vence en 20 días» se lee 19 durante las últimas seis horas de
 *     cada día en Nicaragua.
 *  4. **Que el contador cuadre con su lista.** El encabezado decía «2 permisos
 *     esperan respuesta», se entraba y aparecía uno.
 *
 * Ver docs/staff.md.
 */
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const { Client } = require('pg');

const API = 'http://localhost:3000/graphql';
const SECRET = 'change-me-please-use-32-chars-min!!';
const TIENDA = process.env.AUDIT_STORE ?? 'Ferretería El Yunque';

const env = Object.fromEntries(
  fs
    .readFileSync(path.join(__dirname, '..', '.env'), 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
);

let pasaron = 0;
const fallaron = [];
const ok = (nombre, condicion, detalle = '') => {
  if (condicion) {
    pasaron += 1;
    console.log(`  · ${nombre}`);
  } else {
    fallaron.push(nombre);
    console.log(`  x ${nombre} — ${detalle}`);
  }
};
const seccion = (t) => {
  console.log('');
  console.log(`── ${t} ──`);
};

const db = new Client({
  host: env.POSTGRES_HOST,
  port: Number(env.POSTGRES_PORT),
  user: env.POSTGRES_USER,
  password: env.POSTGRES_PASSWORD,
  database: env.POSTGRES_DB,
});

const uno = async (sql, params) => (await db.query(sql, params)).rows[0];
const num = async (sql, params) =>
  Number(Object.values(await uno(sql, params))[0] ?? 0);

const api = async (token, query, variables) => {
  const r = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  if (j.errors) throw new Error(j.errors[0].message);
  return j.data;
};
const apiFalla = async (token, query, variables) => {
  try {
    await api(token, query, variables);
    return null;
  } catch (e) {
    return e.message;
  }
};

(async () => {
  await db.connect();

  const tienda = await uno(
    `SELECT s.id, s.uuid, s.timezone, u.uuid AS uid, u.email, ut.uuid AS tid
       FROM stores s
       JOIN users_tenants ut ON ut.id = s.user_tenant_id
       JOIN users u ON u.id = ut.user_id
      WHERE s.name = $1`,
    [TIENDA],
  );
  if (!tienda) throw new Error(`No existe la tienda «${TIENDA}».`);
  const dueno = jwt.sign(
    { sub: tienda.uid, email: tienda.email, tid: tienda.tid },
    SECRET,
    { expiresIn: '3h' },
  );

  console.log(`Tienda: ${TIENDA}  ·  zona ${tienda.timezone}`);

  const marca = `Auditoría ${new Date().toISOString().slice(11, 19)}`;

  try {
    // ─── A. El expediente ──────────────────────────────────────────────────
    seccion('A. el expediente');

    const gente = await num(
      `SELECT count(*) FROM employees WHERE store_id = $1`,
      [tienda.id],
    );
    ok('hay expedientes que auditar', gente > 0, `${gente} personas`);

    ok(
      'nadie tiene dos sueldos base vigentes a la vez',
      // Solo el **base**: un empleado puede tener a la vez sueldo base y
      // antigüedad, y son filas distintas de la misma tabla. Exigir una sola
      // fila abierta marcaba como fallo una nómina perfectamente normal.
      (await num(
        `SELECT count(*) FROM (
           SELECT s.employee_id FROM employee_compensation s
             JOIN employees e ON e.id = s.employee_id
            WHERE e.store_id = $1 AND s.effective_to IS NULL
              AND s.compensation_type = 'BASE_SALARY'
            GROUP BY s.employee_id HAVING count(*) > 1
         ) q`,
        [tienda.id],
      )) === 0,
    );

    ok(
      'nadie tiene dos planes de comisión solapados',
      (await num(
        `SELECT count(*) FROM employee_commission_plans a
           JOIN employee_commission_plans b
             ON b.employee_id = a.employee_id AND b.id <> a.id
            AND b.is_active AND a.is_active
           JOIN employees e ON e.id = a.employee_id
          WHERE e.store_id = $1`,
        [tienda.id],
      )) === 0,
    );

    ok(
      'a quien se dio de baja se le quitó la membresía',
      (await num(
        `SELECT count(*) FROM employees e
           JOIN employee_users eu ON eu.employee_id = e.id
           JOIN users_tenants ut ON ut.user_id = eu.user_id
          WHERE e.store_id = $1 AND e.status <> 'ACTIVE'
            AND ut.status = 'ACTIVE'`,
        [tienda.id],
      )) === 0,
    );

    ok(
      'ninguna jornada tiene minutos en negativo',
      (await num(
        `SELECT count(*) FROM employee_attendance a
           JOIN employees e ON e.id = a.employee_id
          WHERE e.store_id = $1 AND coalesce(a.worked_minutes, 0) < 0`,
        [tienda.id],
      )) === 0,
    );

    // ─── B. «Hoy» en la zona de la tienda ──────────────────────────────────
    seccion('B. «hoy» es hoy en la tienda');

    /*
     * La comprobación que importa: que el servidor y la tienda coincidan en
     * qué día es. En UTC, entre las 18:00 y la medianoche de Nicaragua ya es
     * mañana, y todo lo que se cuenta «hasta hoy» se corre un día.
     */
    const hoyTienda = await uno(
      `SELECT (CURRENT_TIMESTAMP AT TIME ZONE $1)::text AS local,
              (CURRENT_TIMESTAMP AT TIME ZONE $1)::date::text AS dia,
              CURRENT_DATE::text AS dia_utc`,
      [tienda.timezone ?? 'America/Managua'],
    );
    ok(
      'la zona de la tienda está configurada',
      !!tienda.timezone,
      String(tienda.timezone),
    );
    console.log(
      `    (en la tienda son las ${hoyTienda.local.slice(11, 16)} del ${hoyTienda.dia}; en UTC, ${hoyTienda.dia_utc})`,
    );

    const resumen = (
      await api(
        dueno,
        `query C($s: String!) {
           employeeDirectory(storeUuid: $s, page: 1, take: 1) {
             total activeCount clockedInCount onLeaveCount monthlyPayroll
             pendingLeaveCount
           }
         }`,
        { s: tienda.uuid },
      )
    ).employeeDirectory;

    ok(
      'el total de gente es el de la base',
      resumen.total === gente,
      `${resumen.total} vs ${gente}`,
    );
    ok(
      'los activos no pasan del total',
      resumen.activeCount <= resumen.total,
      `${resumen.activeCount} de ${resumen.total}`,
    );
    ok(
      'quien está de permiso hoy se cuenta con el día de la tienda',
      resumen.onLeaveCount ===
        (await num(
          `SELECT count(DISTINCT l.employee_id)
             FROM employee_leaves l
             JOIN employees e ON e.id = l.employee_id
            WHERE e.store_id = $1 AND l.status = 'APPROVED'
              AND (CURRENT_TIMESTAMP AT TIME ZONE $2)::date
                  BETWEEN l.start_date AND l.end_date`,
          [tienda.id, tienda.timezone ?? 'America/Managua'],
        )),
      String(resumen.onLeaveCount),
    );

    // ─── C. El flujo de permisos ───────────────────────────────────────────
    seccion('C. permisos: pedir, autorizar, rechazar');

    const persona = await uno(
      `SELECT uuid, btrim(firstname || ' ' || lastname) AS nombre
         FROM employees WHERE store_id = $1 AND status = 'ACTIVE'
        ORDER BY id LIMIT 1`,
      [tienda.id],
    );
    /*
     * El tipo tiene que **exigir autorización**, que es el flujo que se
     * audita. Con uno que no la exige el permiso nace ya aprobado —que es lo
     * correcto y se comprueba aparte, más abajo— y no hay nada que autorizar.
     */
    const tipoPago = await uno(
      `SELECT uuid, name, is_paid FROM employee_leave_types
        WHERE store_id = $1 AND is_paid = true AND requires_approval = true
        LIMIT 1`,
      [tienda.id],
    );
    const tipoLibre = await uno(
      `SELECT uuid, name FROM employee_leave_types
        WHERE store_id = $1 AND requires_approval = false LIMIT 1`,
      [tienda.id],
    );
    ok(
      'hay alguien activo y un tipo con goce que exige autorización',
      !!persona && !!tipoPago,
      JSON.stringify({ persona: persona?.nombre, tipo: tipoPago?.name }),
    );

    const pedir = async (desde, hasta, motivo) => {
      await api(
        dueno,
        `mutation R($input: LeaveInput!) {
           requestEmployeeLeave(input: $input) { status }
         }`,
        {
          input: {
            storeUuid: tienda.uuid,
            employeeUuid: persona.uuid,
            leaveTypeUuid: tipoPago.uuid,
            startDate: desde,
            endDate: hasta,
            reason: motivo,
          },
        },
      );
      return uno(
        `SELECT l.uuid, l.status, l.reason FROM employee_leaves l
           JOIN employees e ON e.id = l.employee_id
          WHERE e.store_id = $1 AND l.reason LIKE $2 ORDER BY l.id DESC LIMIT 1`,
        [tienda.id, `${motivo}%`],
      );
    };

    /*
     * El tipo que **no** exige autorización nace aprobado, sin pasar por
     * nadie. Es lo que hace que una enfermedad no espere el visto bueno del
     * dueño para constar.
     */
    if (tipoLibre) {
      await api(
        dueno,
        `mutation R($input: LeaveInput!) {
           requestEmployeeLeave(input: $input) { status }
         }`,
        {
          input: {
            storeUuid: tienda.uuid,
            employeeUuid: persona.uuid,
            leaveTypeUuid: tipoLibre.uuid,
            startDate: '2027-06-01',
            endDate: '2027-06-01',
            reason: `${marca}: sin autorización`,
          },
        },
      );
      const libre = await uno(
        `SELECT l.status FROM employee_leaves l
           JOIN employees e ON e.id = l.employee_id
          WHERE e.store_id = $1 AND l.reason LIKE $2 ORDER BY l.id DESC LIMIT 1`,
        [tienda.id, `${marca}: sin autorización%`],
      );
      ok(
        `«${tipoLibre.name}» no exige autorización: nace aprobado`,
        libre?.status === 'APPROVED',
        libre?.status,
      );
    }

    const pedido = await pedir('2027-03-01', '2027-03-04', `${marca}: para autorizar`);
    ok('se puede pedir un permiso', !!pedido && pedido.status === 'PENDING',
      JSON.stringify(pedido));

    const enLista = (
      await api(
        dueno,
        `query L($s: String!, $page: Int!, $take: Int!) {
           leavesView(storeUuid: $s, page: $page, take: $take,
                      statuses: [PENDING]) {
             pendingCount total
             data { uuid dayCount isPaid overlappingNames allowedActions }
           }
         }`,
        { s: tienda.uuid, page: 1, take: 100 },
      )
    ).leavesView;

    const fila = enLista.data.find((r) => r.uuid === pedido.uuid);
    ok('aparece en la lista de los que esperan respuesta', !!fila);
    ok('con sus cuatro días contados', fila?.dayCount === 4, String(fila?.dayCount));
    ok('y diciendo que se pagan', fila?.isPaid === true);
    ok(
      'el contador del encabezado cuadra con la lista',
      enLista.pendingCount === enLista.total,
      `${enLista.pendingCount} vs ${enLista.total}`,
    );
    ok(
      'ofrece autorizar y rechazar',
      fila?.allowedActions.includes('APPROVE') &&
        fila?.allowedActions.includes('REJECT'),
      JSON.stringify(fila?.allowedActions),
    );

    /*
     * El dato nuevo: quién más falta esos días. Se pide un segundo permiso
     * solapado y **autorizado**, y el primero tiene que enterarse.
     */
    const otro = await uno(
      `SELECT uuid, btrim(firstname || ' ' || lastname) AS nombre
         FROM employees WHERE store_id = $1 AND status = 'ACTIVE'
           AND uuid <> $2 ORDER BY id LIMIT 1`,
      [tienda.id, persona.uuid],
    );
    if (otro) {
      await api(
        dueno,
        `mutation R($input: LeaveInput!) {
           requestEmployeeLeave(input: $input) { status }
         }`,
        {
          input: {
            storeUuid: tienda.uuid,
            employeeUuid: otro.uuid,
            leaveTypeUuid: tipoPago.uuid,
            startDate: '2027-03-03',
            endDate: '2027-03-05',
            reason: `${marca}: el que solapa`,
          },
        },
      );
      const solapado = await uno(
        `SELECT l.uuid FROM employee_leaves l
           JOIN employees e ON e.id = l.employee_id
          WHERE e.store_id = $1 AND l.reason LIKE $2 ORDER BY l.id DESC LIMIT 1`,
        [tienda.id, `${marca}: el que solapa%`],
      );
      await api(
        dueno,
        `mutation A($s: String!, $u: String!) {
           resolveEmployeeLeave(storeUuid: $s, uuid: $u, approve: true) { status }
         }`,
        { s: tienda.uuid, u: solapado.uuid },
      );

      const reLista = (
        await api(
          dueno,
          `query L($s: String!) {
             leavesView(storeUuid: $s, page: 1, take: 100, statuses: [PENDING]) {
               data { uuid overlappingNames }
             }
           }`,
          { s: tienda.uuid },
        )
      ).leavesView;
      const conSolape = reLista.data.find((r) => r.uuid === pedido.uuid);
      ok(
        'avisa de quién más está de permiso esos mismos días',
        (conSolape?.overlappingNames ?? []).includes(otro.nombre),
        JSON.stringify(conSolape?.overlappingNames),
      );
      ok(
        'y no se cuenta a sí mismo',
        !(conSolape?.overlappingNames ?? []).includes(persona.nombre),
        JSON.stringify(conSolape?.overlappingNames),
      );
    }

    // Autorizar.
    await api(
      dueno,
      `mutation A($s: String!, $u: String!) {
         resolveEmployeeLeave(storeUuid: $s, uuid: $u, approve: true) { status }
       }`,
      { s: tienda.uuid, u: pedido.uuid },
    );
    const autorizado = await uno(
      `SELECT status, approved_by, approved_at FROM employee_leaves WHERE uuid = $1`,
      [pedido.uuid],
    );
    ok('autorizar lo deja aprobado', autorizado.status === 'APPROVED',
      autorizado.status);
    ok('y firmado: queda quién y cuándo',
      !!autorizado.approved_by && !!autorizado.approved_at,
      JSON.stringify(autorizado));

    // Rechazar: exige motivo, y el motivo se añade.
    const paraRechazar = await pedir(
      '2027-04-01',
      '2027-04-02',
      `${marca}: para rechazar`,
    );
    const sinMotivo = await apiFalla(
      dueno,
      `mutation R($s: String!, $u: String!) {
         resolveEmployeeLeave(storeUuid: $s, uuid: $u, approve: false) { status }
       }`,
      { s: tienda.uuid, u: paraRechazar.uuid },
    );
    ok('rechazar sin motivo no se deja', sinMotivo !== null,
      String(sinMotivo).slice(0, 80));

    const corto = await apiFalla(
      dueno,
      `mutation R($s: String!, $u: String!, $r: String!) {
         resolveEmployeeLeave(storeUuid: $s, uuid: $u, approve: false, reason: $r) {
           status
         }
       }`,
      { s: tienda.uuid, u: paraRechazar.uuid, r: 'no' },
    );
    ok('ni con un motivo de dos letras', corto !== null, String(corto).slice(0, 80));

    await api(
      dueno,
      `mutation R($s: String!, $u: String!, $r: String!) {
         resolveEmployeeLeave(storeUuid: $s, uuid: $u, approve: false, reason: $r) {
           status
         }
       }`,
      {
        s: tienda.uuid,
        u: paraRechazar.uuid,
        r: 'Esa semana no hay quien cubra el mostrador.',
      },
    );
    const rechazado = await uno(
      `SELECT status, reason FROM employee_leaves WHERE uuid = $1`,
      [paraRechazar.uuid],
    );
    ok('con motivo sí se rechaza', rechazado.status === 'REJECTED',
      rechazado.status);
    /*
     * Las dos mitades de la conversación. Si el motivo del que decide pisara
     * el del que pidió, la fila diría por qué se dijo que no pero no qué se
     * había pedido, y el mes que viene nadie se acuerda.
     */
    ok(
      'y el motivo se añade al del solicitante, no lo pisa',
      rechazado.reason.includes('para rechazar') &&
        rechazado.reason.includes('no hay quien cubra'),
      rechazado.reason,
    );

    ok(
      'un permiso ya resuelto no se puede volver a resolver',
      (await apiFalla(
        dueno,
        `mutation A($s: String!, $u: String!) {
           resolveEmployeeLeave(storeUuid: $s, uuid: $u, approve: true) { status }
         }`,
        { s: tienda.uuid, u: paraRechazar.uuid },
      )) !== null,
    );

    // ─── D. Invariantes sobre todo el personal ─────────────────────────────
    seccion('D. invariantes sobre todo el personal');

    ok(
      'ningún permiso termina antes de empezar',
      (await num(
        `SELECT count(*) FROM employee_leaves l
           JOIN employees e ON e.id = l.employee_id
          WHERE e.store_id = $1 AND l.end_date < l.start_date`,
        [tienda.id],
      )) === 0,
    );

    ok(
      'todo permiso que exigía autorización dice quién lo resolvió',
      /*
       * Solo los que la exigían. Un permiso de un tipo que se aprueba solo
       * —una enfermedad— no lleva firma porque nadie lo firmó, y pedírsela
       * marcaba como fallo el comportamiento correcto.
       */
      (await num(
        `SELECT count(*) FROM employee_leaves l
           JOIN employees e ON e.id = l.employee_id
           JOIN employee_leave_types t ON t.id = l.leave_type_id
          WHERE e.store_id = $1 AND t.requires_approval = true
            AND l.status IN ('APPROVED', 'REJECTED')
            AND (l.approved_by IS NULL OR l.approved_at IS NULL)`,
        [tienda.id],
      )) === 0,
    );

    ok(
      'ningún rechazo se quedó sin motivo',
      (await num(
        `SELECT count(*) FROM employee_leaves l
           JOIN employees e ON e.id = l.employee_id
          WHERE e.store_id = $1 AND l.status = 'REJECTED'
            AND coalesce(btrim(l.reason), '') = ''`,
        [tienda.id],
      )) === 0,
    );

    ok(
      'nadie tiene dos permisos autorizados que se pisen',
      (await num(
        `SELECT count(*) FROM employee_leaves a
           JOIN employee_leaves b
             ON b.employee_id = a.employee_id AND b.id <> a.id
            AND a.status = 'APPROVED' AND b.status = 'APPROVED'
            AND a.start_date <= b.end_date AND b.start_date <= a.end_date
           JOIN employees e ON e.id = a.employee_id
          WHERE e.store_id = $1`,
        [tienda.id],
      )) === 0,
    );

    ok(
      'ninguna ficha quedó sin nombre',
      (await num(
        `SELECT count(*) FROM employees
          WHERE store_id = $1 AND coalesce(btrim(firstname), '') = ''`,
        [tienda.id],
      )) === 0,
    );

    ok(
      'ninguna asistencia sale antes de entrar',
      (await num(
        `SELECT count(*) FROM employee_attendance a
           JOIN employees e ON e.id = a.employee_id
          WHERE e.store_id = $1 AND a.check_out IS NOT NULL
            AND a.check_out < a.check_in`,
        [tienda.id],
      )) === 0,
    );
  } catch (error) {
    console.log(`\nLa auditoría se cortó: ${error.message}`);
    fallaron.push('la auditoría terminó antes de tiempo');
  } finally {
    // Los permisos de prueba son de 2027 y no estorban a nadie, pero se
    // limpian igual: dejar basura en el expediente de alguien es feo.
    await db
      .query(
        `DELETE FROM employee_leaves
          WHERE reason LIKE 'Auditoría %'
             OR reason LIKE '%Auditoría %: para %'
             OR reason LIKE '%Auditoría %: el que solapa%'`,
      )
      .catch(() => undefined);

    console.log('');
    console.log(`  ${pasaron} comprobaciones pasaron, ${fallaron.length} fallaron`);
    if (fallaron.length) {
      console.log('  Fallaron:');
      for (const f of fallaron) console.log(`    - ${f}`);
    }
    await db.end();
    process.exitCode = fallaron.length ? 1 : 0;
  }
})();
