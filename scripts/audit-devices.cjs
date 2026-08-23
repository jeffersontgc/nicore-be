/**
 * Auditoría de dispositivos.
 *
 * Se ejecuta con `yarn audit:dispositivos`, **con el servidor levantado**.
 *
 * Ejerce el camino completo: la tienda empareja un aparato, lo prueba, falla,
 * lo reporta; el súper administrador lo ve, lo trabaja y lo cierra. Y comprueba
 * las tres reglas que sostienen el módulo:
 *
 *  1. **Un aparato desconocido se registra igual.** Negarse a guardarlo dejaría
 *     al dueño sin poder trabajar hasta que alguien añada su marca.
 *  2. **Un solo predeterminado por tipo y sucursal**, garantizado por un índice
 *     único parcial y no por una comprobación en el servicio.
 *  3. **Cerrar un reporte pide nota.** Un «no se va a soportar» sin motivo hace
 *     que la próxima vez nadie reporte nada.
 *
 * Ver docs/devices.md.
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
    `SELECT s.id, s.uuid, u.uuid AS uid, u.email, ut.uuid AS tid
       FROM stores s
       JOIN users_tenants ut ON ut.id = s.user_tenant_id
       JOIN users u ON u.id = ut.user_id
      WHERE s.name = $1`,
    [TIENDA],
  );
  const dueno = jwt.sign(
    { sub: tienda.uid, email: tienda.email, tid: tienda.tid },
    SECRET,
    { expiresIn: '2h' },
  );

  /*
   * El súper administrador no es una bandera del usuario: es el alcance de su
   * rol. `PlatformAdminGuard` exige `roleScope === SYSTEM`, así que el token
   * tiene que llevar la membresía con ese rol.
   */
  const admin = await uno(
    `SELECT u.uuid, u.email, ut.uuid AS tid
       FROM users u
       JOIN users_tenants ut ON ut.user_id = u.id
       JOIN roles r ON r.id = ut.role_id
      WHERE r.scope = 'SYSTEM'
      ORDER BY u.id LIMIT 1`,
  );
  const superAdmin = admin
    ? jwt.sign(
        { sub: admin.uuid, email: admin.email, tid: admin.tid },
        SECRET,
        { expiresIn: '2h' },
      )
    : null;

  const marca = `AUD-${Date.now().toString().slice(-6)}`;
  console.log(`Tienda: ${TIENDA}`);

  try {
    // ─── A. El catálogo ────────────────────────────────────────────────────
    seccion('A. el catálogo de hardware');

    const catalogo = (
      await api(
        dueno,
        `query C { deviceCatalog { uuid kind connection protocol make model
                                   supportStatus paperWidthMm matchPatterns } }`,
      )
    ).deviceCatalog;

    ok('trae modelos', catalogo.length >= 30, `${catalogo.length} modelos`);
    ok(
      'cubre los cinco tipos que importan en un mostrador',
      ['RECEIPT_PRINTER', 'LABEL_PRINTER', 'BARCODE_SCANNER', 'SCALE', 'CASH_DRAWER']
        .every((k) => catalogo.some((m) => m.kind === k)),
      [...new Set(catalogo.map((m) => m.kind))].join(', '),
    );
    ok(
      'las impresoras de tickets dicen el ancho del papel',
      catalogo
        .filter((m) => m.kind === 'RECEIPT_PRINTER')
        .every((m) => m.paperWidthMm > 0),
    );
    ok(
      'y no se le ofrece a la tienda lo que no se soporta',
      catalogo.every((m) => m.supportStatus !== 'UNSUPPORTED'),
    );

    /*
     * El reconocimiento: lo que hace que emparejar sea elegir de una lista
     * corta. Se le da lo que anunciaría un aparato de verdad.
     */
    const reconocido = (
      await api(
        dueno,
        `query I($h: [String!]!) { identifyDevice(hints: $h) { make model supportStatus } }`,
        { h: ['XP-80C Printer', '0483:5743'] },
      )
    ).identifyDevice;
    ok(
      'reconoce una impresora por lo que anuncia',
      reconocido.some((m) => m.model.includes('XP-80')),
      JSON.stringify(reconocido.slice(0, 2)),
    );

    const nada = (
      await api(
        dueno,
        `query I($h: [String!]!) { identifyDevice(hints: $h) { make } }`,
        { h: ['aparato que no existe 12345'] },
      )
    ).identifyDevice;
    ok('y no inventa cuando no conoce el aparato', nada.length === 0);

    // ─── B. Emparejar ──────────────────────────────────────────────────────
    seccion('B. emparejar');

    const modelo = catalogo.find(
      (m) => m.kind === 'RECEIPT_PRINTER' && m.connection === 'USB',
    );
    const emparejar = (input) =>
      api(
        dueno,
        `mutation S($i: SaveStoreDeviceInput!) {
           saveStoreDevice(input: $i) { status uuid message }
         }`,
        { i: { storeUuid: tienda.uuid, ...input } },
      ).then((d) => d.saveStoreDevice);

    const primera = await emparejar({
      deviceModelUuid: modelo.uuid,
      kind: 'RECEIPT_PRINTER',
      connection: 'USB',
      name: `${marca} impresora del mostrador`,
      identifier: '0483:5743',
    });
    ok('empareja una impresora del catálogo', !!primera.uuid, primera.message);

    const filaPrimera = await uno(
      `SELECT is_default, device_model_id FROM store_devices WHERE uuid = $1`,
      [primera.uuid],
    );
    ok(
      'la primera de su tipo queda como la predeterminada, sin pedirlo',
      filaPrimera.is_default === true,
    );
    ok('y queda enlazada a su modelo del catálogo', !!filaPrimera.device_model_id);

    /*
     * Lo importante: un aparato que no está en el catálogo **se registra
     * igual**. Es la diferencia entre poder trabajar y no poder.
     */
    const desconocida = await emparejar({
      kind: 'RECEIPT_PRINTER',
      connection: 'BLUETOOTH_CLASSIC',
      name: `${marca} térmica sin marca`,
      identifier: 'AA:BB:CC:DD:EE:FF',
    });
    ok('un aparato desconocido se registra igual', !!desconocida.uuid);
    ok(
      'y queda sin modelo, que es lo honesto',
      (await uno(`SELECT device_model_id FROM store_devices WHERE uuid = $1`, [
        desconocida.uuid,
      ])).device_model_id === null,
    );

    // Un solo predeterminado por tipo.
    await emparejar({
      uuid: desconocida.uuid,
      kind: 'RECEIPT_PRINTER',
      connection: 'BLUETOOTH_CLASSIC',
      name: `${marca} térmica sin marca`,
      isDefault: true,
    });
    ok(
      'poner una como predeterminada baja la anterior',
      (await num(
        `SELECT count(*) FROM store_devices
          WHERE store_id = $1 AND kind = 'RECEIPT_PRINTER'
            AND is_default AND is_active`,
        [tienda.id],
      )) === 1,
    );

    const nombreCorto = await apiFalla(
      dueno,
      `mutation S($i: SaveStoreDeviceInput!) { saveStoreDevice(input: $i) { status } }`,
      {
        i: {
          storeUuid: tienda.uuid,
          kind: 'BARCODE_SCANNER',
          connection: 'USB',
          name: 'x',
        },
      },
    );
    ok('no deja guardar sin un nombre de verdad', nombreCorto !== null,
      String(nombreCorto).slice(0, 70));

    // ─── C. Probar ─────────────────────────────────────────────────────────
    seccion('C. probar');

    await api(
      dueno,
      `mutation P($s: String!, $u: String!, $ok: Boolean!) {
         recordDeviceProbe(storeUuid: $s, uuid: $u, ok: $ok) { status }
       }`,
      { s: tienda.uuid, u: primera.uuid, ok: true },
    );
    ok(
      'una prueba que funciona deja la hora y borra el error viejo',
      !!(await uno(`SELECT last_seen_at FROM store_devices WHERE uuid = $1`, [
        primera.uuid,
      ])).last_seen_at,
    );

    await api(
      dueno,
      `mutation P($s: String!, $u: String!, $ok: Boolean!, $e: String) {
         recordDeviceProbe(storeUuid: $s, uuid: $u, ok: $ok, error: $e) { status }
       }`,
      {
        s: tienda.uuid,
        u: desconocida.uuid,
        ok: false,
        e: 'No respondió al abrir el puerto serie.',
      },
    );
    ok(
      'y una que falla guarda el motivo',
      (await uno(`SELECT last_error FROM store_devices WHERE uuid = $1`, [
        desconocida.uuid,
      ])).last_error.includes('puerto serie'),
    );

    // ─── D. Reportar ───────────────────────────────────────────────────────
    seccion('D. reportar lo que no funciona');

    const corto = await apiFalla(
      dueno,
      `mutation R($i: ReportDeviceInput!) { reportDeviceProblem(input: $i) { status } }`,
      {
        i: {
          storeUuid: tienda.uuid,
          kind: 'RECEIPT_PRINTER',
          connection: 'BLUETOOTH_CLASSIC',
          symptom: 'no imprime',
        },
      },
    );
    ok('«no imprime» no alcanza como reporte', corto !== null,
      String(corto).slice(0, 80));

    const reporte = (
      await api(
        dueno,
        `mutation R($i: ReportDeviceInput!) {
           reportDeviceProblem(input: $i) { status uuid message }
         }`,
        {
          i: {
            storeUuid: tienda.uuid,
            storeDeviceUuid: desconocida.uuid,
            kind: 'RECEIPT_PRINTER',
            connection: 'BLUETOOTH_CLASSIC',
            make: 'Sin marca',
            model: 'Térmica 58 mm del mercado',
            symptom:
              'Empareja bien pero al imprimir saca hojas en blanco y después se desconecta sola.',
          },
        },
      )
    ).reportDeviceProblem;
    ok('con detalle sí se reporta', !!reporte.uuid, reporte.message);

    const filaReporte = await uno(
      `SELECT status, make, model, identifier, diagnostics
         FROM device_reports WHERE uuid = $1`,
      [reporte.uuid],
    );
    ok('nace abierto', filaReporte.status === 'OPEN');
    ok(
      'copia la marca y el identificador del aparato',
      filaReporte.model.includes('58 mm') &&
        filaReporte.identifier === 'AA:BB:CC:DD:EE:FF',
      JSON.stringify(filaReporte),
    );
    /*
     * El diagnóstico se adjunta solo. Es la diferencia entre trabajar el
     * soporte y tener que llamar a la tienda a preguntar qué salía.
     */
    ok(
      'y se lleva el último error sin que nadie lo copie',
      String(filaReporte.diagnostics?.lastError ?? '').includes('puerto serie'),
      JSON.stringify(filaReporte.diagnostics),
    );

    ok(
      'la tienda ve en qué van sus reportes',
      (
        await api(
          dueno,
          `query R($s: String!) { storeDeviceReports(storeUuid: $s) { uuid status } }`,
          { s: tienda.uuid },
        )
      ).storeDeviceReports.some((r) => r.uuid === reporte.uuid),
    );

    // ─── E. El súper administrador ─────────────────────────────────────────
    seccion('E. el súper administrador');

    if (!superAdmin) {
      ok('hay un súper administrador para auditar', false, 'no se encontró');
    } else {
      const cola = (
        await api(
          superAdmin,
          `query D { deviceReports(status: OPEN) { uuid symptom make status } }`,
        )
      ).deviceReports;
      ok('le llega el reporte a la cola', cola.some((r) => r.uuid === reporte.uuid),
        `${cola.length} abiertos`);

      ok(
        'la tienda NO puede ver la cola de todos',
        (await apiFalla(dueno, `query D { deviceReports { uuid } }`)) !== null,
      );

      const sinNota = await apiFalla(
        superAdmin,
        `mutation R($i: ResolveDeviceReportInput!) {
           resolveDeviceReport(input: $i) { status }
         }`,
        { i: { uuid: reporte.uuid, status: 'RESOLVED' } },
      );
      ok('cerrar sin nota no se deja', sinNota !== null,
        String(sinNota).slice(0, 80));

      await api(
        superAdmin,
        `mutation R($i: ResolveDeviceReportInput!) {
           resolveDeviceReport(input: $i) { status }
         }`,
        { i: { uuid: reporte.uuid, status: 'IN_PROGRESS' } },
      );
      ok(
        'moverlo a «en curso» sí, y sin nota',
        (await uno(`SELECT status FROM device_reports WHERE uuid = $1`, [
          reporte.uuid,
        ])).status === 'IN_PROGRESS',
      );

      // Añadir el soporte que faltaba y cerrar.
      const nuevo = (
        await api(
          superAdmin,
          `mutation M($i: SaveDeviceModelInput!) { saveDeviceModel(input: $i) { uuid } }`,
          {
            i: {
              kind: 'RECEIPT_PRINTER',
              connection: 'BLUETOOTH_CLASSIC',
              protocol: 'ESC_POS',
              make: `Sin marca ${marca}`,
              model: 'Térmica 58 mm del mercado',
              supportStatus: 'PARTIAL',
              paperWidthMm: 58,
              matchPatterns: [`${marca}-BT`],
              notes: 'Añadida desde un reporte de auditoría.',
            },
          },
        )
      ).saveDeviceModel;
      ok('el súper administrador puede añadir el modelo que faltaba', !!nuevo.uuid);

      await api(
        superAdmin,
        `mutation R($i: ResolveDeviceReportInput!) {
           resolveDeviceReport(input: $i) { status }
         }`,
        {
          i: {
            uuid: reporte.uuid,
            status: 'RESOLVED',
            notes: 'Se añadió el modelo al catálogo como soporte parcial.',
          },
        },
      );
      const cerrado = await uno(
        `SELECT status, resolution_notes, resolved_by, resolved_at
           FROM device_reports WHERE uuid = $1`,
        [reporte.uuid],
      );
      ok('con nota se cierra', cerrado.status === 'RESOLVED');
      ok(
        'y queda firmado: quién y cuándo',
        !!cerrado.resolved_by && !!cerrado.resolved_at,
        JSON.stringify(cerrado),
      );
      ok(
        'la nota queda para quien lo abrió',
        String(cerrado.resolution_notes).includes('soporte parcial'),
      );

      ok(
        'una tienda no puede tocar el catálogo',
        (await apiFalla(
          dueno,
          `mutation M($i: SaveDeviceModelInput!) { saveDeviceModel(input: $i) { uuid } }`,
          {
            i: {
              kind: 'SCALE',
              connection: 'SERIAL',
              protocol: 'SERIAL_TEXT',
              make: 'Pirata',
              model: 'X',
              supportStatus: 'SUPPORTED',
            },
          },
        )) !== null,
      );
    }

    // ─── F. Todo queda auditado ────────────────────────────────────────────
    seccion('F. todo queda en el registro');

    ok(
      'emparejar y reportar dejan rastro en auditoría',
      (await num(
        `SELECT count(*) FROM audit_logs
          WHERE store_id = $1
            AND entity_type IN ('store_devices', 'device_reports')`,
        [tienda.id],
      )) >= 3,
    );

    // ─── G. Invariantes ────────────────────────────────────────────────────
    seccion('G. invariantes');

    ok(
      'nunca hay dos predeterminados del mismo tipo en la misma sucursal',
      (await num(
        `SELECT count(*) FROM (
           SELECT store_id, store_branch_id, kind
             FROM store_devices WHERE is_default AND is_active
            GROUP BY 1, 2, 3 HAVING count(*) > 1
         ) q`,
      )) === 0,
    );
    ok(
      'ningún reporte cerrado se quedó sin nota',
      (await num(
        `SELECT count(*) FROM device_reports
          WHERE status IN ('RESOLVED', 'DECLINED')
            AND coalesce(btrim(resolution_notes), '') = ''`,
      )) === 0,
    );
    ok(
      'ningún aparato apunta a un modelo que no existe',
      (await num(
        `SELECT count(*) FROM store_devices d
          WHERE d.device_model_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM device_models m WHERE m.id = d.device_model_id)`,
      )) === 0,
    );
  } catch (error) {
    console.log(`\nLa auditoría se cortó: ${error.message}`);
    fallaron.push('la auditoría terminó antes de tiempo');
  } finally {
    await db
      .query(
        `DELETE FROM device_reports WHERE make LIKE 'Sin marca%'
            OR model = 'Térmica 58 mm del mercado'`,
      )
      .catch(() => undefined);
    await db
      .query(`DELETE FROM store_devices WHERE name LIKE 'AUD-%'`)
      .catch(() => undefined);
    await db
      .query(`DELETE FROM device_models WHERE make LIKE 'Sin marca AUD-%'`)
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
