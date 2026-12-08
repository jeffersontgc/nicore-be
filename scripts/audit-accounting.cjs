/**
 * Auditoría de contabilidad.
 *
 * Se ejecuta con `yarn audit:contabilidad`, **con el servidor levantado**.
 *
 * Comprueba dos cosas distintas y las dos hacen falta:
 *
 *  1. **Los libros por dentro.** Que ningún asiento esté descuadrado, que nada
 *     se haya contabilizado dos veces, que el saldo de cada cuenta sea la suma
 *     de sus líneas. Es SQL contra lo guardado.
 *  2. **Que los informes digan la verdad.** Que el balance de comprobación
 *     cuadre en sus dos parejas de columnas, que el balance general cumpla la
 *     ecuación contable, que el estado de resultados salga de las mismas
 *     cuentas y que los totales sumen **solo las cuentas de detalle**. Es la
 *     API real, cruzada contra la base.
 *
 * Lo segundo es lo que no puede faltar: un informe puede estar mal con los
 * libros perfectos, y es el informe lo que el dueño mira para decidir.
 *
 * Ver docs/accounting.md.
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
/** En contabilidad un céntimo importa: la tolerancia es medio céntimo. */
const igual = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005;
const c$ = (n) => Number(n).toFixed(2);

const db = new Client({
  host: env.POSTGRES_HOST,
  port: Number(env.POSTGRES_PORT),
  user: env.POSTGRES_USER,
  password: env.POSTGRES_PASSWORD,
  database: env.POSTGRES_DB,
});

const uno = async (sql, params) => (await db.query(sql, params)).rows[0];
const filas = async (sql, params) => (await db.query(sql, params)).rows;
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
  if (!tienda) throw new Error(`No existe la tienda «${TIENDA}».`);
  const dueno = jwt.sign(
    { sub: tienda.uid, email: tienda.email, tid: tienda.tid },
    SECRET,
    { expiresIn: '3h' },
  );

  // Un rango que abarque toda la operación de la tienda.
  const rango = await uno(
    `SELECT coalesce(min(entry_date), current_date)::text AS desde,
            coalesce(max(entry_date), current_date)::text AS hasta
       FROM journal_entries WHERE store_id = $1`,
    [tienda.id],
  );
  const DESDE = rango.desde;
  const HASTA = rango.hasta;

  console.log(`Tienda: ${TIENDA}`);
  console.log(`Rango:  ${DESDE} → ${HASTA}`);

  try {
    // ─── A. Los asientos, uno a uno ────────────────────────────────────────
    seccion('A. los asientos');

    const total = await num(
      `SELECT count(*) FROM journal_entries WHERE store_id = $1`,
      [tienda.id],
    );
    ok('hay asientos que auditar', total > 0, `${total} asientos`);

    /*
     * Descuadre **en céntimos enteros**, no en flotantes.
     *
     * Es la misma comparación que hace el motor antes de insertar. Comparar en
     * flotantes daría diferencias de 0.0000001 en asientos perfectos y las
     * escondería en asientos rotos por un céntimo.
     */
    const descuadrados = await filas(
      `SELECT je.entry_number,
              sum(round(l.debit * 100))  AS debe,
              sum(round(l.credit * 100)) AS haber
         FROM journal_entries je
         JOIN journal_entry_lines l ON l.journal_entry_id = je.id
        WHERE je.store_id = $1 AND je.status <> 'VOIDED'
        GROUP BY je.id, je.entry_number
       HAVING sum(round(l.debit * 100)) <> sum(round(l.credit * 100))
        LIMIT 5`,
      [tienda.id],
    );
    ok(
      'ningún asiento está descuadrado, contando en céntimos',
      descuadrados.length === 0,
      descuadrados.map((d) => `${d.entry_number}: ${d.debe} vs ${d.haber}`).join(' · '),
    );

    ok(
      'ningún asiento se quedó sin líneas',
      (await num(
        `SELECT count(*) FROM journal_entries je
          WHERE je.store_id = $1 AND je.status <> 'VOIDED'
            AND NOT EXISTS (SELECT 1 FROM journal_entry_lines l
                             WHERE l.journal_entry_id = je.id)`,
        [tienda.id],
      )) === 0,
    );

    ok(
      'ninguna línea carga y abona a la vez',
      (await num(
        `SELECT count(*) FROM journal_entry_lines l
           JOIN journal_entries je ON je.id = l.journal_entry_id
          WHERE je.store_id = $1 AND l.debit > 0 AND l.credit > 0`,
        [tienda.id],
      )) === 0,
    );

    ok(
      'ninguna línea es de importe cero por los dos lados',
      (await num(
        `SELECT count(*) FROM journal_entry_lines l
           JOIN journal_entries je ON je.id = l.journal_entry_id
          WHERE je.store_id = $1 AND je.status <> 'VOIDED'
            AND coalesce(l.debit, 0) = 0 AND coalesce(l.credit, 0) = 0`,
        [tienda.id],
      )) === 0,
    );

    ok(
      'ningún número de asiento está repetido',
      (await num(
        `SELECT count(*) FROM (
           SELECT entry_number FROM journal_entries
            WHERE store_id = $1 AND entry_number IS NOT NULL
            GROUP BY entry_number HAVING count(*) > 1
         ) q`,
        [tienda.id],
      )) === 0,
    );

    ok(
      'ningún asiento contabilizado quedó sin número',
      (await num(
        `SELECT count(*) FROM journal_entries
          WHERE store_id = $1 AND status = 'POSTED'
            AND (entry_number IS NULL OR entry_number = '')`,
        [tienda.id],
      )) === 0,
    );

    // ─── B. Un documento, un asiento ───────────────────────────────────────
    seccion('B. un documento, un asiento');

    const duplicados = await filas(
      `SELECT source_type, source_id, count(*) AS veces
         FROM journal_entries
        WHERE store_id = $1 AND source_type IS NOT NULL AND source_id IS NOT NULL
          AND status <> 'VOIDED'
        GROUP BY source_type, source_id
       HAVING count(*) > 1
        LIMIT 5`,
      [tienda.id],
    );
    ok(
      'ningún documento se contabilizó dos veces',
      duplicados.length === 0,
      duplicados.map((d) => `${d.source_type}#${d.source_id} ×${d.veces}`).join(' · '),
    );

    /*
     * El barrido tiene que ser idempotente: relanzarlo es la herramienta de
     * reparación, y si escribiera de nuevo duplicaría el balance entero.
     */
    const antesDelBarrido = await num(
      `SELECT count(*) FROM journal_entries WHERE store_id = $1`,
      [tienda.id],
    );
    await api(
      dueno,
      `mutation P($s: String!, $f: String!, $t: String!) {
         postAccountingEntries(storeUuid: $s, from: $f, to: $t) { __typename }
       }`,
      { s: tienda.uuid, f: DESDE, t: HASTA },
    );
    const trasBarrido = await num(
      `SELECT count(*) FROM journal_entries WHERE store_id = $1`,
      [tienda.id],
    );
    ok(
      'volver a barrer el mismo rango no escribe de más',
      trasBarrido === antesDelBarrido,
      `${antesDelBarrido} → ${trasBarrido}`,
    );

    ok(
      'y no quedó nada pendiente de contabilizar en el rango',
      (
        await api(
          dueno,
          `query P($s: String!, $f: String!, $t: String!) {
             accountingPending(storeUuid: $s, from: $f, to: $t) { count }
           }`,
          { s: tienda.uuid, f: DESDE, t: HASTA },
        )
      ).accountingPending.every((r) => r.count === 0),
    );

    // ─── C. El balance de comprobación ─────────────────────────────────────
    seccion('C. el balance de comprobación');

    const tb = (
      await api(
        dueno,
        `query T($s: String!, $f: String!, $t: String!) {
           trialBalance(storeUuid: $s, from: $f, to: $t) {
             totalDebit totalCredit difference
             totalDebitBalance totalCreditBalance balanceDifference
             isBalanced accountCount
             rows { accountCode accountName isControl openingBalance debit credit balance }
           }
         }`,
        { s: tienda.uuid, f: DESDE, t: HASTA },
      )
    ).trialBalance;

    ok('el informe se declara cuadrado', tb.isBalanced === true);
    ok(
      'los movimientos del rango cuadran: debe = haber',
      igual(tb.totalDebit, tb.totalCredit),
      `${c$(tb.totalDebit)} vs ${c$(tb.totalCredit)}`,
    );
    ok(
      'y los saldos finales también, que es la otra pareja',
      igual(tb.totalDebitBalance, tb.totalCreditBalance),
      `${c$(tb.totalDebitBalance)} vs ${c$(tb.totalCreditBalance)}`,
    );

    /*
     * Los totales suman **solo las cuentas de detalle**. Sumar también las de
     * control contaría cada importe dos veces y la balanza diría que no cuadra
     * estando perfecta.
     */
    const sumaDetalle = tb.rows
      .filter((r) => !r.isControl)
      .reduce((a, r) => a + Number(r.debit), 0);
    ok(
      'los totales suman solo las cuentas de detalle, no las de control',
      igual(tb.totalDebit, sumaDetalle),
      `total ${c$(tb.totalDebit)} vs detalle ${c$(sumaDetalle)}`,
    );

    // Y contra la base: el mismo debe, calculado a mano.
    const debeReal = await num(
      `SELECT coalesce(sum(l.debit), 0)
         FROM journal_entry_lines l
         JOIN journal_entries je ON je.id = l.journal_entry_id
        WHERE je.store_id = $1 AND je.status = 'POSTED'
          AND je.entry_date BETWEEN $2::date AND $3::date`,
      [tienda.id, DESDE, HASTA],
    );
    ok(
      'y el debe del informe es el de los libros',
      igual(tb.totalDebit, debeReal),
      `informe ${c$(tb.totalDebit)} vs libros ${c$(debeReal)}`,
    );

    // ─── D. El balance general ─────────────────────────────────────────────
    seccion('D. el balance general');

    const bs = (
      await api(
        dueno,
        `query B($s: String!, $f: String!, $t: String!) {
           balanceSheet(storeUuid: $s, from: $f, to: $t) {
             assets liabilities equity periodResult
             difference isBalanced hasPending pendingCount
           }
         }`,
        { s: tienda.uuid, f: DESDE, t: HASTA },
      )
    ).balanceSheet;

    ok('el balance general se declara cuadrado', bs.isBalanced === true);
    ok(
      'activo = pasivo + patrimonio',
      igual(bs.assets, Number(bs.liabilities) + Number(bs.equity)),
      `${c$(bs.assets)} vs ${c$(Number(bs.liabilities) + Number(bs.equity))}`,
    );
    ok(
      'y avisa si hay documentos fuera del libro',
      typeof bs.hasPending === 'boolean',
      String(bs.hasPending),
    );

    // ─── E. El estado de resultados ────────────────────────────────────────
    seccion('E. el estado de resultados');

    const is = (
      await api(
        dueno,
        `query I($s: String!, $f: String!, $t: String!) {
           incomeStatement(storeUuid: $s, from: $f, to: $t) {
             revenue returns netRevenue costOfGoods grossProfit
             operatingExpenses otherIncome netResult hasPending
           }
         }`,
        { s: tienda.uuid, f: DESDE, t: HASTA },
      )
    ).incomeStatement;

    ok(
      'el margen bruto es la venta neta menos el costo',
      igual(is.grossProfit, Number(is.netRevenue) - Number(is.costOfGoods)),
      `${c$(is.grossProfit)} vs ${c$(Number(is.netRevenue) - Number(is.costOfGoods))}`,
    );
    ok(
      'y el resultado es el margen menos gastos más otros ingresos',
      igual(
        is.netResult,
        Number(is.grossProfit) - Number(is.operatingExpenses) + Number(is.otherIncome),
      ),
      `${c$(is.netResult)} vs ${c$(Number(is.grossProfit) - Number(is.operatingExpenses) + Number(is.otherIncome))}`,
    );
    ok(
      'la utilidad del período llega al patrimonio del balance',
      igual(bs.periodResult, is.netResult),
      `balance ${c$(bs.periodResult)} vs resultados ${c$(is.netResult)}`,
    );

    // ─── F. El mayor de una cuenta ─────────────────────────────────────────
    seccion('F. el mayor');

    const cuenta = await uno(
      `SELECT a.uuid, a.code, a.name
         FROM accounts a
        WHERE a.store_id = $1
          AND EXISTS (SELECT 1 FROM journal_entry_lines l
                       JOIN journal_entries je ON je.id = l.journal_entry_id
                      WHERE l.account_id = a.id AND je.status = 'POSTED')
        ORDER BY a.code LIMIT 1`,
      [tienda.id],
    );
    const lv = (
      await api(
        dueno,
        `query L($s: String!, $a: String!, $f: String!, $t: String!) {
           ledgerView(storeUuid: $s, accountUuid: $a, from: $f, to: $t, take: 500) {
             openingBalance closingBalance totalDebit totalCredit
             data { debit credit runningBalance }
           }
         }`,
        { s: tienda.uuid, a: cuenta.uuid, f: DESDE, t: HASTA },
      )
    ).ledgerView;

    ok(`el mayor de ${cuenta.code} trae movimientos`, lv.data.length > 0,
      `${lv.data.length} filas`);
    ok(
      'el saldo final es el de apertura más lo que se movió',
      igual(
        lv.closingBalance,
        Number(lv.openingBalance) + Number(lv.totalDebit) - Number(lv.totalCredit),
      ),
      `${c$(lv.closingBalance)} vs ${c$(Number(lv.openingBalance) + Number(lv.totalDebit) - Number(lv.totalCredit))}`,
    );
    /*
     * El saldo corre fila a fila. Si la última fila no coincide con el saldo
     * final, es que la columna que ve el contador y el total que ve abajo
     * salen de dos cálculos distintos — y entonces uno de los dos miente.
     */
    ok(
      'y el saldo que corre en la última fila es ese mismo',
      igual(lv.data[lv.data.length - 1].runningBalance, lv.closingBalance),
      `última ${c$(lv.data[lv.data.length - 1].runningBalance)} vs cierre ${c$(lv.closingBalance)}`,
    );

    // ─── G. Revertir, no borrar ────────────────────────────────────────────
    seccion('G. revertir, no borrar');

    // Una marca por corrida: así dos auditorías seguidas no se pisan y el
    // asiento se puede encontrar después sin depender de lo que devuelva la
    // mutación.
    const marca = `Auditoría ${new Date().toISOString().slice(0, 19)}`;
    const manual = await api(
      dueno,
      `mutation C($input: JournalEntryInput!) {
         createJournalEntry(input: $input) { status uuid }
       }`,
      {
        input: {
          storeUuid: tienda.uuid,
          entryDate: HASTA,
          description: `${marca}: asiento de prueba para revertir`,
          lines: [
            { accountUuid: cuenta.uuid, debit: 100, credit: 0, description: 'prueba' },
            { accountUuid: cuenta.uuid, debit: 0, credit: 100, description: 'prueba' },
          ],
        },
      },
    );
    /*
     * El uuid se lee de la base y no de la respuesta: `SuccessResponse.uuid` no
     * es el del asiento, y confiar en él dejaba la auditoría diciendo «ese
     * asiento no existe» sobre uno que sí se había creado.
     */
    const creado = await uno(
      `SELECT uuid, status FROM journal_entries
        WHERE store_id = $1 AND description = $2`,
      [tienda.id, `${marca}: asiento de prueba para revertir`],
    );
    const manualUuid = creado?.uuid;
    ok(
      'se puede crear un asiento manual cuadrado',
      !!manualUuid,
      JSON.stringify({ creado, respuesta: manual.createJournalEntry }),
    );
    ok('y nace en borrador, no contabilizado', creado?.status === 'DRAFT', creado?.status);

    const descuadrado = await apiFalla(
      dueno,
      `mutation C($input: JournalEntryInput!) {
         createJournalEntry(input: $input) { status }
       }`,
      {
        input: {
          storeUuid: tienda.uuid,
          entryDate: HASTA,
          description: `${marca}: asiento descuadrado a propósito`,
          lines: [
            { accountUuid: cuenta.uuid, debit: 100, credit: 0 },
            { accountUuid: cuenta.uuid, debit: 0, credit: 90 },
          ],
        },
      },
    );
    ok(
      'y NO se puede crear uno descuadrado',
      descuadrado !== null,
      String(descuadrado).slice(0, 90),
    );

    await api(
      dueno,
      `mutation P($s: String!, $u: String!) {
         postJournalEntry(storeUuid: $s, uuid: $u) { status }
       }`,
      { s: tienda.uuid, u: manualUuid },
    );
    const antesDeRevertir = await num(
      `SELECT count(*) FROM journal_entries WHERE store_id = $1`,
      [tienda.id],
    );
    await api(
      dueno,
      `mutation R($s: String!, $u: String!, $r: String!) {
         reverseJournalEntry(storeUuid: $s, uuid: $u, reason: $r) { status }
       }`,
      { s: tienda.uuid, u: manualUuid, r: `${marca}: comprobar la reversión` },
    );
    ok(
      'revertir crea un asiento nuevo en vez de borrar el viejo',
      (await num(`SELECT count(*) FROM journal_entries WHERE store_id = $1`, [
        tienda.id,
      ])) === antesDeRevertir + 1,
    );
    /*
     * El original **se queda en POSTED**, y eso es lo correcto.
     *
     * Marcarlo REVERSED parece más expresivo y es un error de bulto: los
     * informes solo cuentan lo POSTED, así que el original desaparecería del
     * balance *además* de su contrapartida y el efecto se aplicaría dos veces.
     * Que está revertido se sabe por el enlace, no por el estado.
     *
     * La primera versión de esta auditoría exigía justo el fallo que el
     * proyecto ya había corregido. Ver docs/accounting.md § «Revertir, no
     * borrar».
     */
    const original = await uno(
      `SELECT id, status FROM journal_entries WHERE uuid = $1`,
      [manualUuid],
    );
    ok(
      'el original se queda contabilizado, que es lo correcto',
      original?.status === 'POSTED',
      JSON.stringify(original),
    );

    const contrario = await uno(
      `SELECT je.entry_number, je.entry_date,
              sum(l.debit) AS debe, sum(l.credit) AS haber
         FROM journal_entries je
         JOIN journal_entry_lines l ON l.journal_entry_id = je.id
        WHERE je.reversed_entry_id = $1
        GROUP BY je.id, je.entry_number, je.entry_date`,
      [original.id],
    );
    ok(
      'y queda enlazado con su contrario por `reversed_entry_id`',
      !!contrario,
      JSON.stringify(contrario),
    );
    ok(
      'el contrario tiene el mismo importe, del otro lado',
      !!contrario && igual(contrario.debe, 100) && igual(contrario.haber, 100),
      JSON.stringify(contrario),
    );
    /*
     * La reversión se asienta con la fecha de hoy, no con la del original: si
     * el período de aquel ya se declaró, meter el contrario ahí cambiaría un
     * mes cerrado.
     *
     * «Hoy» es **en la zona de la tienda**, no en UTC. A las nueve de la noche
     * en Managua ya es el día siguiente en UTC, y comparar contra UTC marcaba
     * un fallo que no existía.
     */
    const hoyEnLaTienda = await num(
      `SELECT to_char(
                (now() AT TIME ZONE coalesce(
                  (SELECT timezone FROM stores WHERE id = $1),
                  'America/Managua'))::date, 'YYYYMMDD')::int`,
      [tienda.id],
    );
    const fechaContrario = contrario
      ? Number(
          (await num(
            `SELECT to_char($1::date, 'YYYYMMDD')::int`,
            [contrario.entry_date],
          )),
        )
      : 0;
    ok(
      'y se asienta con la fecha de hoy en la tienda, no con la del original',
      fechaContrario === hoyEnLaTienda,
      `asiento ${fechaContrario} vs hoy ${hoyEnLaTienda}`,
    );

    // Tras revertir, los libros tienen que seguir cuadrando.
    const tb2 = (
      await api(
        dueno,
        `query T($s: String!, $f: String!, $t: String!) {
           trialBalance(storeUuid: $s, from: $f, to: $t) { isBalanced }
         }`,
        { s: tienda.uuid, f: DESDE, t: HASTA },
      )
    ).trialBalance;
    ok('y el balance sigue cuadrando después de revertir', tb2.isBalanced === true);

    // ─── G2. Anular una venta contabilizada ────────────────────────────────
    seccion('G2. anular una venta contabilizada');
    {

    const hoy = (
      await uno(
        `SELECT (now() AT TIME ZONE coalesce(
                  (SELECT timezone FROM stores WHERE id = $1),
                  'America/Managua'))::date::text AS hoy`,
        [tienda.id],
      )
    ).hoy;
    const sucursal = await uno(
      `SELECT uuid, id FROM store_branches
        WHERE store_id = $1 AND is_main = true LIMIT 1`,
      [tienda.id],
    );
    const vendedor = await uno(
      `SELECT u.uuid AS uid, u.email, ut.uuid AS tid
         FROM employees e
         JOIN employee_users eu ON eu.employee_id = e.id
         JOIN users u ON u.id = eu.user_id
         JOIN users_tenants ut ON ut.user_id = u.id
        WHERE e.store_id = $1
        LIMIT 1`,
      [tienda.id],
    );
    const cajero = jwt.sign(
      { sub: vendedor.uid, email: vendedor.email, tid: vendedor.tid },
      SECRET,
      { expiresIn: '3h' },
    );
    const metodoEfectivo = await uno(
      `SELECT uuid FROM payment_methods
        WHERE store_id = $1 AND is_active = true AND type = 'CASH' LIMIT 1`,
      [tienda.id],
    );
    const metodoTarjeta = await uno(
      `SELECT uuid FROM payment_methods
        WHERE store_id = $1 AND is_active = true AND type = 'CARD' LIMIT 1`,
      [tienda.id],
    );
    const variante = await uno(
      `SELECT pv.id, pv.uuid, pv.base_price
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         JOIN inventory_balances ib
           ON ib.product_variant_id = pv.id AND ib.store_branch_id = $2
        WHERE p.store_id = $1 AND pv.base_price >= 10 AND ib.quantity >= 50
        ORDER BY pv.id LIMIT 1`,
      [tienda.id, sucursal.id],
    );
    const clienteFiado = await uno(
      `SELECT c.uuid, c.id
         FROM customers c
         JOIN customer_credit_accounts a ON a.customer_id = c.id
        WHERE c.store_id = $1
          AND coalesce(a.credit_limit, 0) - coalesce(a.current_balance, 0) >= 50
        ORDER BY c.id LIMIT 1`,
      [tienda.id],
    );
    ok(
      'hay con qué vender: efectivo, tarjeta, una variante con existencia y un cliente con fiado',
      !!(metodoEfectivo && metodoTarjeta && variante && clienteFiado),
      JSON.stringify({ metodoEfectivo, metodoTarjeta, variante, clienteFiado }),
    );

    const sesionAbierta = await uno(
      `SELECT cs.id FROM cash_register_sessions cs
         JOIN cash_registers cr ON cr.id = cs.cash_register_id
        WHERE cr.store_id = $1 AND cs.status = 'OPEN' LIMIT 1`,
      [tienda.id],
    );
    if (!sesionAbierta) {
      const caja = await uno(
        `SELECT uuid FROM cash_registers WHERE store_id = $1 AND is_active = true LIMIT 1`,
        [tienda.id],
      );
      await api(
        cajero,
        `mutation O($input: OpenCashSessionInput!) {
           openCashSession(input: $input) { status }
         }`,
        {
          input: {
            storeUuid: tienda.uuid,
            cashRegisterUuid: caja.uuid,
            openingAmount: 2000,
          },
        },
      );
    }

    const barrer = () =>
      api(
        dueno,
        `mutation P($s: String!, $f: String!, $t: String!) {
           postAccountingEntries(storeUuid: $s, from: $f, to: $t) { __typename }
         }`,
        { s: tienda.uuid, f: DESDE, t: hoy },
      );
    const foto = async () => {
      const r = await api(
        dueno,
        `query F($s: String!, $f: String!, $t: String!) {
           incomeStatement(storeUuid: $s, from: $f, to: $t) {
             revenue costOfGoods netResult
           }
           balanceSheet(storeUuid: $s, from: $f, to: $t) {
             assets liabilities equity
           }
           trialBalance(storeUuid: $s, from: $f, to: $t) { isBalanced }
         }`,
        { s: tienda.uuid, f: DESDE, t: hoy },
      );
      return r;
    };
    const vender = (opciones) =>
      api(
        cajero,
        `mutation V($input: CreateSaleInput!) {
           createSale(input: $input) { uuid saleNumber status }
         }`,
        {
          input: {
            storeUuid: tienda.uuid,
            branchUuid: sucursal.uuid,
            items: [{ variantUuid: variante.uuid, quantity: 3 }],
            ...opciones,
          },
        },
      ).then((d) => d.createSale);
    const anular = (uuid, motivo = 'Auditoría: anulación de prueba') =>
      api(
        cajero,
        `mutation C($input: CancelSaleInput!) {
           cancelSale(input: $input) { status }
         }`,
        { input: { storeUuid: tienda.uuid, uuid, reason: motivo } },
      );
    const idDe = async (uuid) =>
      (await uno(`SELECT id, status, sale_number FROM sales WHERE uuid = $1`, [uuid]));
    const existencia = () =>
      num(
        `SELECT coalesce(quantity, 0) FROM inventory_balances
          WHERE product_variant_id = $1 AND store_branch_id = $2`,
        [variante.id, sucursal.id],
      );
    const cuentaCancelaciones = (saleId) =>
      num(
        `SELECT count(*) FROM journal_entries
          WHERE store_id = $1 AND source_type = 'SALE_CANCEL' AND source_id = $2::text`,
        [tienda.id, saleId],
      );
    const asientosDeLaVenta = (saleId) =>
      num(
        `SELECT count(*) FROM journal_entries
          WHERE store_id = $1 AND source_id = $2::text
            AND source_type IN ('SALE', 'SALE_CANCEL')`,
        [tienda.id, saleId],
      );
    const reembolsos = (saleNumber) =>
      num(
        `SELECT count(*) FROM cash_movements
          WHERE movement_type = 'REFUND' AND description LIKE '%' || $1 || '%'`,
        [saleNumber],
      );

    // 1. Contabilizada, pago mixto (efectivo + tarjeta + fiado).
    await barrer();
    const antes = await foto();
    const mixta = await vender({
      customerUuid: clienteFiado.uuid,
      creditAmount: 10,
      payments: [
        { paymentMethodUuid: metodoTarjeta.uuid, amount: 10 },
        { paymentMethodUuid: metodoEfectivo.uuid, amount: 100000 },
      ],
    });
    ok('la venta de pago mixto se registra', !!mixta?.uuid, JSON.stringify(mixta));
    const ventaMixta = await idDe(mixta.uuid);
    await barrer();
    const original = await uno(
      `SELECT id, status FROM journal_entries
        WHERE store_id = $1 AND source_type = 'SALE' AND source_id = $2::text`,
      [tienda.id, ventaMixta.id],
    );
    ok('el barrido la contabiliza', !!original, JSON.stringify(original));

    await anular(mixta.uuid);
    ok(
      'anularla deja la venta CANCELLED',
      (await idDe(mixta.uuid)).status === 'CANCELLED',
    );
    const reverso = await uno(
      `SELECT je.id, je.status, je.reversed_entry_id, je.entry_date::text AS fecha,
              j.code AS diario
         FROM journal_entries je
         JOIN accounting_journals j ON j.id = je.journal_id
        WHERE je.store_id = $1 AND je.source_type = 'SALE_CANCEL'
          AND je.source_id = $2::text`,
      [tienda.id, ventaMixta.id],
    );
    ok(
      'hay UN asiento SALE_CANCEL, POSTED, en el diario VEN',
      (await cuentaCancelaciones(ventaMixta.id)) === 1 &&
        reverso?.status === 'POSTED' &&
        reverso?.diario === 'VEN',
      JSON.stringify(reverso),
    );
    ok(
      'enlazado al original por `reversed_entry_id`',
      !!reverso && String(reverso.reversed_entry_id) === String(original.id),
      JSON.stringify(reverso),
    );
    ok(
      'y con la fecha de hoy en la tienda',
      reverso?.fecha === hoy,
      `${reverso?.fecha} vs ${hoy}`,
    );
    ok(
      'el original sigue POSTED',
      (await uno(`SELECT status FROM journal_entries WHERE id = $1`, [original.id]))
        .status === 'POSTED',
    );
    const sinNetear = await filas(
      `SELECT account_id, customer_id,
              sum(round(debit * 100) - round(credit * 100)) AS neto
         FROM journal_entry_lines
        WHERE journal_entry_id = ANY($1::bigint[])
        GROUP BY account_id, customer_id
       HAVING sum(round(debit * 100) - round(credit * 100)) <> 0`,
      [[original.id, reverso?.id ?? 0]],
    );
    ok(
      'original + reverso netean a cero por cuenta (y por cliente en el fiado)',
      sinNetear.length === 0,
      JSON.stringify(sinNetear),
    );

    const despues = await foto();
    ok(
      'el estado de resultados queda como antes de la venta',
      igual(antes.incomeStatement.revenue, despues.incomeStatement.revenue) &&
        igual(antes.incomeStatement.costOfGoods, despues.incomeStatement.costOfGoods) &&
        igual(antes.incomeStatement.netResult, despues.incomeStatement.netResult),
      `${JSON.stringify(antes.incomeStatement)} vs ${JSON.stringify(despues.incomeStatement)}`,
    );
    ok(
      'el balance general queda como antes de la venta',
      igual(antes.balanceSheet.assets, despues.balanceSheet.assets) &&
        igual(antes.balanceSheet.liabilities, despues.balanceSheet.liabilities) &&
        igual(antes.balanceSheet.equity, despues.balanceSheet.equity),
      `${JSON.stringify(antes.balanceSheet)} vs ${JSON.stringify(despues.balanceSheet)}`,
    );
    ok('y la balanza cuadra', despues.trialBalance.isBalanced === true);

    // 2. Idempotencia y reversas manuales.
    ok(
      'anular dos veces falla con «ya estaba anulada»',
      /ya estaba anulada/.test((await apiFalla(
        cajero,
        `mutation C($input: CancelSaleInput!) { cancelSale(input: $input) { status } }`,
        {
          input: {
            storeUuid: tienda.uuid,
            uuid: mixta.uuid,
            reason: 'Auditoría: segunda anulación',
          },
        },
      )) ?? ''),
    );
    const totalAntes = await num(
      `SELECT count(*) FROM journal_entries WHERE store_id = $1`,
      [tienda.id],
    );
    await barrer();
    ok(
      'ni la segunda anulación ni un nuevo barrido duplican reversos',
      (await cuentaCancelaciones(ventaMixta.id)) === 1 &&
        (await num(`SELECT count(*) FROM journal_entries WHERE store_id = $1`, [
          tienda.id,
        ])) === totalAntes,
    );
    const uuidOriginal = (
      await uno(`SELECT uuid FROM journal_entries WHERE id = $1`, [original.id])
    ).uuid;
    const uuidReverso = (
      await uno(`SELECT uuid FROM journal_entries WHERE id = $1`, [reverso.id])
    ).uuid;
    const revertirA = (uuid) =>
      apiFalla(
        dueno,
        `mutation R($s: String!, $u: String!, $r: String!) {
           reverseJournalEntry(storeUuid: $s, uuid: $u, reason: $r) { status }
         }`,
        { s: tienda.uuid, u: uuid, r: 'Auditoría: reversa manual' },
      );
    ok(
      'revertir a mano el original dice que ya está revertido',
      /ya está revertido/.test((await revertirA(uuidOriginal)) ?? ''),
    );
    const rechazo = await revertirA(uuidReverso);
    ok(
      'revertir a mano la anulación de una venta se rechaza',
      /anulación de una venta/.test(rechazo ?? ''),
      String(rechazo),
    );

    // 3. Anulada antes de contabilizar: el libro no se entera.
    const noContab = await vender({
      payments: [{ paymentMethodUuid: metodoEfectivo.uuid, amount: 100000 }],
    });
    const ventaNoContab = await idDe(noContab.uuid);
    await anular(noContab.uuid);
    await barrer();
    ok(
      'una venta anulada antes de contabilizar no genera ningún asiento',
      (await asientosDeLaVenta(ventaNoContab.id)) === 0,
    );

    // 4. Período de hoy cerrado: la anulación falla entera.
    const cerrable = await vender({
      payments: [{ paymentMethodUuid: metodoEfectivo.uuid, amount: 100000 }],
    });
    const ventaCerrable = await idDe(cerrable.uuid);
    await barrer();
    const periodoHoy = await uno(
      `SELECT id, status FROM accounting_periods
        WHERE store_id = $1 AND $2::date BETWEEN start_date AND end_date`,
      [tienda.id, hoy],
    );
    const existenciaAntes = await existencia();
    const reembolsosAntes = await reembolsos(ventaCerrable.sale_number);
    try {
      await db.query(
        `UPDATE accounting_periods SET status = 'CLOSED' WHERE id = $1`,
        [periodoHoy.id],
      );
      const falla = await apiFalla(
        cajero,
        `mutation C($input: CancelSaleInput!) { cancelSale(input: $input) { status } }`,
        {
          input: {
            storeUuid: tienda.uuid,
            uuid: cerrable.uuid,
            reason: 'Auditoría: período cerrado',
          },
        },
      );
      ok(
        'con el período de hoy cerrado la anulación falla con un mensaje claro',
        /período contable/.test(falla ?? ''),
        String(falla),
      );
      ok(
        'y no persiste nada: venta, existencia, reembolso y asiento intactos',
        (await idDe(cerrable.uuid)).status !== 'CANCELLED' &&
          (await existencia()) === existenciaAntes &&
          (await reembolsos(ventaCerrable.sale_number)) === reembolsosAntes &&
          (await cuentaCancelaciones(ventaCerrable.id)) === 0,
      );
    } finally {
      await db.query(
        `UPDATE accounting_periods SET status = $2::accounting_period_status
          WHERE id = $1`,
        [periodoHoy.id, periodoHoy.status],
      );
    }
    await anular(cerrable.uuid, 'Auditoría: limpieza tras el período cerrado');
    ok(
      'con el período reabierto la anulación sí pasa',
      (await idDe(cerrable.uuid)).status === 'CANCELLED' &&
        (await cuentaCancelaciones(ventaCerrable.id)) === 1,
    );

    // 5. Con devoluciones, no se anula.
    const conDevolucion = await vender({
      payments: [{ paymentMethodUuid: metodoEfectivo.uuid, amount: 100000 }],
    });
    const ventaDev = await idDe(conDevolucion.uuid);
    const itemDev = await uno(
      `SELECT uuid FROM sale_items WHERE sale_id = $1 LIMIT 1`,
      [ventaDev.id],
    );
    await api(
      cajero,
      `mutation D($input: CreateSaleReturnInput!) {
         createSaleReturn(input: $input) { status }
       }`,
      {
        input: {
          storeUuid: tienda.uuid,
          saleUuid: conDevolucion.uuid,
          reason: 'Auditoría: devolución previa',
          lines: [{ saleItemUuid: itemDev.uuid, quantity: 1 }],
          refundMethodUuid: metodoEfectivo.uuid,
        },
      },
    );
    await barrer();
    const estadoDev = (await idDe(conDevolucion.uuid)).status;
    const existenciaDev = await existencia();
    const asientosDev = await asientosDeLaVenta(ventaDev.id);
    const fallaDev = await apiFalla(
      cajero,
      `mutation C($input: CancelSaleInput!) { cancelSale(input: $input) { status } }`,
      {
        input: {
          storeUuid: tienda.uuid,
          uuid: conDevolucion.uuid,
          reason: 'Auditoría: anular con devolución',
        },
      },
    );
    ok(
      'anular una venta con devoluciones falla pidiendo otra devolución',
      /ya tiene devoluciones/.test(fallaDev ?? ''),
      String(fallaDev),
    );
    ok(
      'y no persiste nada: estado, existencia y asientos igual',
      (await idDe(conDevolucion.uuid)).status === estadoDev &&
        estadoDev !== 'CANCELLED' &&
        (await existencia()) === existenciaDev &&
        (await asientosDeLaVenta(ventaDev.id)) === asientosDev &&
        (await cuentaCancelaciones(ventaDev.id)) === 0,
      `${estadoDev}`,
    );

    }

    // ─── H. Los saldos de las cuentas ──────────────────────────────────────
    seccion('H. los saldos de las cuentas');

    ok(
      'ninguna línea apunta a una cuenta de otra tienda',
      (await num(
        `SELECT count(*) FROM journal_entry_lines l
           JOIN journal_entries je ON je.id = l.journal_entry_id
           JOIN accounts a ON a.id = l.account_id
          WHERE je.store_id = $1 AND a.store_id <> je.store_id`,
        [tienda.id],
      )) === 0,
    );

    ok(
      'ninguna línea carga contra una cuenta de control',
      (await num(
        `SELECT count(*) FROM journal_entry_lines l
           JOIN journal_entries je ON je.id = l.journal_entry_id
           JOIN accounts a ON a.id = l.account_id
          WHERE je.store_id = $1
            AND EXISTS (SELECT 1 FROM accounts h WHERE h.parent_id = a.id)`,
        [tienda.id],
      )) === 0,
    );

    ok(
      'todas las cuentas que el motor necesita están mapeadas',
      (await num(
        `SELECT count(*) FROM accounting_account_mappings m
          WHERE m.store_id = $1 AND m.account_id IS NULL`,
        [tienda.id],
      )) === 0,
    );

    // ─── I. Los períodos ───────────────────────────────────────────────────
    seccion('I. los períodos');

    ok(
      'los períodos no se solapan entre sí',
      (await num(
        `SELECT count(*) FROM accounting_periods a
           JOIN accounting_periods b
             ON b.store_id = a.store_id AND b.id <> a.id
            AND a.start_date <= b.end_date AND b.start_date <= a.end_date
          WHERE a.store_id = $1`,
        [tienda.id],
      )) === 0,
    );

    ok(
      'ningún asiento cayó fuera de todo período',
      (await num(
        `SELECT count(*) FROM journal_entries je
          WHERE je.store_id = $1
            AND NOT EXISTS (
              SELECT 1 FROM accounting_periods p
               WHERE p.store_id = je.store_id
                 AND je.entry_date BETWEEN p.start_date AND p.end_date)`,
        [tienda.id],
      )) === 0,
    );

    /*
     * Puede haber varios períodos abiertos a la vez —julio sin declarar y
     * agosto corriendo es lo normal en una tienda de barrio—, así que exigir
     * uno solo era inventarse una regla. Lo que sí no puede pasar es que un
     * asiento caiga en un período ya cerrado.
     */
    const periodosAbiertos = await num(
      `SELECT count(*) FROM accounting_periods
        WHERE store_id = $1 AND status = 'OPEN'`,
      [tienda.id],
    );
    ok('hay al menos un período abierto para poder operar', periodosAbiertos >= 1,
      `${periodosAbiertos} abiertos`);

    ok(
      'ningún asiento cayó dentro de un período ya cerrado',
      (await num(
        `SELECT count(*) FROM journal_entries je
           JOIN accounting_periods p
             ON p.store_id = je.store_id
            AND je.entry_date BETWEEN p.start_date AND p.end_date
          WHERE je.store_id = $1 AND p.status IN ('CLOSED', 'LOCKED')`,
        [tienda.id],
      )) === 0,
    );

    // ─── J. Lo que ve el dueño de un vistazo ───────────────────────────────
    seccion('J. el resumen que ve el dueño');

    const ov = (
      await api(
        dueno,
        `query O($s: String!) {
           accountingOverview(storeUuid: $s) {
             isActive pendingCount draftCount totalDebit totalCredit outOfBalance
           }
         }`,
        { s: tienda.uuid },
      )
    ).accountingOverview;
    ok('dice que la contabilidad está activa', ov.isActive === true);
    ok(
      'dice que cuadra, y es verdad',
      igual(ov.outOfBalance, 0) && tb2.isBalanced === true,
      `descuadre ${c$(ov.outOfBalance)}`,
    );
    ok(
      'y el número de pendientes es el de verdad',
      ov.pendingCount === 0,
      `${ov.pendingCount} pendientes`,
    );
  } catch (error) {
    console.log(`\nLa auditoría se cortó: ${error.message}`);
    fallaron.push('la auditoría terminó antes de tiempo');
  } finally {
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
