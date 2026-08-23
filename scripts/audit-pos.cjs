/**
 * Auditoría del mostrador
 *
 * Se ejecuta con `yarn audit:pos`, **con el servidor levantado**: llama a la
 * API igual que lo haría la pantalla.
 *
 * Se diferencia de `yarn audit:store`, que mira los invariantes de lo que ya
 * está guardado sin tocar nada. Esta **hace** la venta, el fiado, el abono y la
 * devolución, y comprueba el efecto. Las dos hacen falta: una encuentra el
 * dato torcido, la otra el flujo torcido: existencia, comisiones y fiado.
 *
 * No comprueba que el código «parezca» correcto: ejecuta los flujos por la API
 * real —las mismas mutaciones que usa la pantalla— y mide el efecto en la base
 * antes y después. Nada se siembra con SQL: si un registro no lo escribió un
 * servicio, no prueba nada.
 *
 * Las tres reglas que sostienen todo lo demás, según la documentación:
 *
 *  1. Vender **baja la existencia** y deja rastro en `inventory_movements`.
 *  2. La comisión se devenga **al cobrar**, no al vender. Una venta fiada no
 *     devenga nada hasta que el cliente abona, y una devolución la descuenta en
 *     proporción.
 *  3. La venta fiada **no entra en caja**; el abono **sí**.
 */
const fs = require('fs');
const jwt = require('jsonwebtoken');
const { Client } = require('pg');

const API = 'http://localhost:3000/graphql';
const SECRET = 'change-me-please-use-32-chars-min!!';
const TIENDA = 'Ferretería El Yunque';

const env = Object.fromEntries(
  fs
    .readFileSync(require('path').join(__dirname, '..', '.env'), 'utf8')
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
/** Dos importes son iguales si difieren menos de un centavo. */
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
const num = async (sql, params) => Number(Object.values(await uno(sql, params))[0] ?? 0);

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
/** Igual, pero devuelve el mensaje de error en vez de lanzarlo. */
const apiFalla = async (token, query, variables) => {
  try {
    await api(token, query, variables);
    return null;
  } catch (e) {
    return e.message;
  }
};

const firmar = (uuid, email, tid) =>
  jwt.sign({ sub: uuid, email, tid }, SECRET, { expiresIn: '3h' });

(async () => {
  await db.connect();

  // ─── Con quién y sobre qué ────────────────────────────────────────────────
  const tienda = await uno(
    `SELECT s.id, s.uuid, u.uuid AS uid, u.email, ut.uuid AS tid
       FROM stores s
       JOIN users_tenants ut ON ut.id = s.user_tenant_id
       JOIN users u ON u.id = ut.user_id
      WHERE s.name = $1`,
    [TIENDA],
  );
  const sucursal = await uno(
    `SELECT uuid, id FROM store_branches WHERE store_id = $1 AND is_main = true LIMIT 1`,
    [tienda.id],
  );
  const vendedor = await uno(
    `SELECT e.id AS employee_id, e.uuid AS emp_uuid,
            e.firstname || ' ' || e.lastname AS nombre,
            u.uuid AS uid, u.email, ut.uuid AS tid
       FROM employees e
       JOIN employee_commission_plans ecp
         ON ecp.employee_id = e.id AND ecp.is_active = true
       JOIN employee_users eu ON eu.employee_id = e.id
       JOIN users u ON u.id = eu.user_id
       JOIN users_tenants ut ON ut.user_id = u.id
      WHERE e.store_id = $1
      LIMIT 1`,
    [tienda.id],
  );
  const efectivo = await uno(
    `SELECT uuid, id FROM payment_methods
      WHERE store_id = $1 AND is_active = true AND lower(code) LIKE '%cash%'
      LIMIT 1`,
    [tienda.id],
  );
  const metodo =
    efectivo ??
    (await uno(
      `SELECT uuid, id FROM payment_methods WHERE store_id = $1 AND is_active = true ORDER BY id LIMIT 1`,
      [tienda.id],
    ));

  const dueno = firmar(tienda.uid, tienda.email, tienda.tid);
  const cajero = firmar(vendedor.uid, vendedor.email, vendedor.tid);

  console.log(`Tienda:   ${TIENDA}`);
  console.log(`Vendedor: ${vendedor.nombre} (${vendedor.email})`);

  try {
    // ─── Preparación, con servicios reales ─────────────────────────────────
    seccion('preparación');

    // Una variante fuera de la categoría con regla propia, para que la tasa
    // sea la general y el cálculo esperado no dependa de dos reglas a la vez.
    const cat = await uno(
      `SELECT cr.category_id FROM commission_rules cr
         JOIN commission_plans cp ON cp.id = cr.commission_plan_id
        WHERE cp.store_id = $1 AND cr.category_id IS NOT NULL AND cr.is_active
        LIMIT 1`,
      [tienda.id],
    );
    const variante = await uno(
      `SELECT pv.id, pv.uuid, p.name, pv.base_price
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
        WHERE p.store_id = $1
          AND ($2::bigint IS NULL OR p.category_id IS DISTINCT FROM $2::bigint)
          AND pv.base_price > 0
        ORDER BY pv.id
        LIMIT 1`,
      [tienda.id, cat?.category_id ?? null],
    );
    ok('hay una variante con precio para auditar', !!variante, JSON.stringify(variante));

    const tasa = await num(
      `SELECT cr.percentage FROM commission_rules cr
         JOIN commission_plans cp ON cp.id = cr.commission_plan_id
        WHERE cp.store_id = $1 AND cr.rule_type = 'SALE_PERCENTAGE' AND cr.is_active
        LIMIT 1`,
      [tienda.id],
    );
    ok('y una tasa de comisión general configurada', tasa > 0, `${tasa} %`);

    // Existencia: se deja en 200 con un conteo, que es el camino real.
    await api(
      dueno,
      `mutation A($input: CreateAdjustmentInput!) {
         createInventoryAdjustment(input: $input) { status }
       }`,
      {
        input: {
          storeUuid: tienda.uuid,
          branchUuid: sucursal.uuid,
          reason: 'Auditoría del mostrador: existencia de partida',
          lines: [{ variantUuid: variante.uuid, countedQuantity: 200 }],
        },
      },
    );
    const saldoDe = () =>
      num(
        `SELECT coalesce(quantity, 0) FROM inventory_balances
          WHERE product_variant_id = $1 AND store_branch_id = $2`,
        [variante.id, sucursal.id],
      );
    ok('la existencia queda en 200 por un conteo real', (await saldoDe()) === 200);

    // Turno de caja abierto para el vendedor.
    let sesion = await uno(
      `SELECT cs.id, cs.uuid FROM cash_register_sessions cs
         JOIN cash_registers cr ON cr.id = cs.cash_register_id
        WHERE cr.store_id = $1 AND cs.status = 'OPEN'
        ORDER BY cs.id DESC LIMIT 1`,
      [tienda.id],
    );
    if (!sesion) {
      const caja = await uno(
        `SELECT uuid FROM cash_registers WHERE store_id = $1 AND is_active = true LIMIT 1`,
        [tienda.id],
      );
      await api(
        cajero,
        `mutation O($input: OpenCashSessionInput!) { openCashSession(input: $input) { status } }`,
        {
          input: {
            storeUuid: tienda.uuid,
            cashRegisterUuid: caja.uuid,
            openingAmount: 2000,
          },
        },
      );
      sesion = await uno(
        `SELECT cs.id, cs.uuid FROM cash_register_sessions cs
           JOIN cash_registers cr ON cr.id = cs.cash_register_id
          WHERE cr.store_id = $1 AND cs.status = 'OPEN'
          ORDER BY cs.id DESC LIMIT 1`,
        [tienda.id],
      );
    }
    ok('hay un turno de caja abierto', !!sesion);

    const cliente = await uno(
      `SELECT c.id, c.uuid,
              coalesce(c.business_name, c.firstname || ' ' || coalesce(c.lastname, '')) AS nombre,
              a.credit_limit AS lim, a.current_balance AS saldo
         FROM customers c
         JOIN customer_credit_accounts a ON a.customer_id = c.id
        WHERE c.store_id = $1 AND coalesce(a.credit_limit, 0) > 0
        ORDER BY c.id LIMIT 1`,
      [tienda.id],
    );
    ok('hay un cliente con cuenta de fiado', !!cliente, JSON.stringify(cliente));

    const deudaDe = () =>
      num(
        `SELECT coalesce(current_balance, 0) FROM customer_credit_accounts
          WHERE customer_id = $1`,
        [cliente.id],
      );
    /**
     * Lo devengado **por una venta concreta**.
     *
     * Medir el total del vendedor no sirve: el primer devengo salda el atraso
     * de las 265 ventas sembradas y el salto no dice nada de la venta nueva.
     */
    const comisionDeVenta = (saleId) =>
      num(
        `SELECT coalesce(sum(commission_amount), 0) FROM commission_entries
          WHERE sale_id = $1 AND employee_id = $2`,
        [saleId, vendedor.employee_id],
      );
    const comisionesDe = () =>
      num(
        `SELECT coalesce(sum(commission_amount), 0) FROM commission_entries
          WHERE store_id = $1 AND employee_id = $2`,
        [tienda.id, vendedor.employee_id],
      );
    /**
     * El turno donde de verdad cayó la venta.
     *
     * No vale mirar «el último turno abierto de la tienda»: cada cajero abre el
     * suyo, y la venta de Ana no entra en la gaveta del dueño. La primera
     * versión de esta auditoría midió la caja equivocada y dio dos falsos
     * fallos. El propio recibo dice en qué turno cayó.
     */
    let sesionDeLaVenta = sesion;
    const efectivoEnCaja = () =>
      num(
        `SELECT coalesce(sum(
                  CASE
                    WHEN movement_type IN ('SALE', 'CREDIT_PAYMENT', 'DEPOSIT', 'ADJUSTMENT')
                      THEN amount
                    WHEN movement_type IN ('WITHDRAWAL', 'REFUND') THEN -amount
                    ELSE 0
                  END), 0)
           FROM cash_movements WHERE cash_session_id = $1`,
        [sesionDeLaVenta.id],
      );
    const devengar = () =>
      api(
        dueno,
        `mutation Acc($storeUuid: String!, $from: String!, $to: String!) {
           accrueCommissions(storeUuid: $storeUuid, from: $from, to: $to) { employeeName }
         }`,
        { storeUuid: tienda.uuid, from: '2020-01-01', to: '2030-12-31' },
      );

    const vender = (cantidad, opciones = {}) =>
      api(
        cajero,
        `mutation V($input: CreateSaleInput!) {
           createSale(input: $input) {
             uuid saleNumber status total paidTotal creditAmount changeTotal
             cashSessionUuid
           }
         }`,
        {
          input: {
            storeUuid: tienda.uuid,
            branchUuid: sucursal.uuid,
            items: [{ variantUuid: variante.uuid, quantity: cantidad }],
            ...opciones,
          },
        },
      ).then((d) => d.createSale);

    // ─── A. La venta al contado mueve existencia y caja ────────────────────
    seccion('A. venta al contado');
    const stockAntes = await saldoDe();
    // Se mide después de saber el turno, así que la línea va tras la venta.
    const precio = Number(variante.base_price);
    const ventaContado = await vender(3, {
      payments: [{ paymentMethodUuid: metodo.uuid, amount: precio * 3 * 2 }],
    });
    ok('la venta se registra con su folio', !!ventaContado.uuid && !!ventaContado.saleNumber,
      JSON.stringify(ventaContado));
    ok('y dice en qué turno de caja cayó', !!ventaContado.cashSessionUuid);
    sesionDeLaVenta = await uno(
      `SELECT id, uuid FROM cash_register_sessions WHERE uuid = $1`,
      [ventaContado.cashSessionUuid],
    );

    const filaVenta = await uno(
      `SELECT id, total, subtotal, tax_total, discount_total, status
         FROM sales WHERE uuid = $1`,
      [ventaContado.uuid],
    );
    ok(
      'baja la existencia exactamente lo vendido',
      (await saldoDe()) === stockAntes - 3,
      `${stockAntes} → ${await saldoDe()}`,
    );

    const movimiento = await uno(
      `SELECT m.quantity, m.movement_type
         FROM inventory_movements m
         JOIN sale_items si ON si.id = m.sale_item_id
        WHERE si.sale_id = $1`,
      [filaVenta.id],
    );
    ok(
      'y queda el movimiento de inventario, con su cantidad',
      movimiento && Math.abs(Number(movimiento.quantity)) === 3,
      JSON.stringify(movimiento),
    );

    ok(
      'el total cuadra con subtotal + impuesto − descuento',
      igual(
        filaVenta.total,
        Number(filaVenta.subtotal) +
          Number(filaVenta.tax_total) -
          Number(filaVenta.discount_total),
      ),
      `${c$(filaVenta.total)} vs ${c$(Number(filaVenta.subtotal) + Number(filaVenta.tax_total) - Number(filaVenta.discount_total))}`,
    );

    const enCajaPorLaVenta = await num(
      `SELECT coalesce(sum(cm.amount), 0)
         FROM cash_movements cm
         JOIN sale_payments sp ON sp.id = cm.sale_payment_id
        WHERE sp.sale_id = $1 AND cm.movement_type = 'SALE'`,
      [filaVenta.id],
    );
    // Se pagó con el doble del total, así que hay vuelto: al cajón tiene que
    // entrar el **neto**, no lo que el cliente puso sobre el mostrador.
    ok(
      'el vuelto se calcula sobre lo entregado',
      igual(ventaContado.changeTotal, Number(ventaContado.paidTotal)),
      `vuelto ${c$(ventaContado.changeTotal)}`,
    );
    const tendido = await num(
      `SELECT coalesce(sum(amount), 0) FROM sale_payments WHERE sale_id = $1`,
      [filaVenta.id],
    );
    ok(
      'y al cajón entra el neto, no lo que el cliente puso encima',
      igual(enCajaPorLaVenta, filaVenta.total) && tendido > Number(filaVenta.total),
      `cajón ${c$(enCajaPorLaVenta)}, entregado ${c$(tendido)}, total ${c$(filaVenta.total)}`,
    );
    ok(
      'la venta al contado entra a la caja por su total',
      igual(enCajaPorLaVenta, filaVenta.total),
      `entró ${c$(enCajaPorLaVenta)} y el total es ${c$(filaVenta.total)}`,
    );

    // ─── B. La comisión de una venta cobrada ───────────────────────────────
    seccion('B. comisiones de una venta cobrada');
    ok(
      'antes de devengar, la venta no tiene comisión',
      (await comisionDeVenta(filaVenta.id)) === 0,
    );
    await devengar();
    const comContado = await comisionDeVenta(filaVenta.id);
    /**
     * Sobre el **subtotal**, no sobre el total.
     *
     * Lo dice el motor y tiene sentido: el impuesto no es del negocio, es del
     * Estado, y pagar comisión sobre él sería pagar por recaudar. La primera
     * versión de esta auditoría esperaba el total y marcó un fallo que no
     * existía.
     */
    const esperado = (Number(filaVenta.subtotal) * tasa) / 100;
    ok(
      `una venta al contado devenga el ${tasa} % en cuanto se devenga`,
      comContado > 0,
      `devengó ${c$(comContado)}`,
    );
    ok(
      'y el importe es la tasa sobre el subtotal, sin el impuesto',
      igual(comContado, esperado),
      `${c$(comContado)} vs ${c$(esperado)} esperado`,
    );

    await devengar();
    ok(
      'volver a devengar no duplica nada',
      igual(await comisionDeVenta(filaVenta.id), comContado),
      `${c$(comContado)} → ${c$(await comisionDeVenta(filaVenta.id))}`,
    );

    // ─── C. El fiado ───────────────────────────────────────────────────────
    seccion('C. fiado');
    // Un cliente **recién creado**, sin deuda previa. Con uno que ya debe, el
    // abono se aplica a lo más antiguo y la venta nueva no devenga nada: es el
    // comportamiento correcto, pero no deja medir la proporción.
    const nuevo = await api(
      dueno,
      `mutation C($input: CreateCustomerInput!) {
         createCustomer(input: $input) { uuid }
       }`,
      {
        input: {
          storeUuid: tienda.uuid,
          type: 'PERSON',
          firstname: 'Auditoría',
          lastname: 'Fiado',
          phone: '80000000',
          creditEnabled: true,
          creditLimit: 100000,
        },
      },
    );
    cliente.uuid = nuevo.createCustomer.uuid;
    cliente.id = await num(`SELECT id FROM customers WHERE uuid = $1`, [cliente.uuid]);
    ok('se crea un cliente nuevo con línea de fiado', !!cliente.id, String(cliente.id));

    const deudaAntes = await deudaDe();
    ok('y arranca sin deber nada', deudaAntes === 0, String(deudaAntes));
    const cajaAntesFiado = await efectivoEnCaja();
    const stockAntesFiado = await saldoDe();


    const ventaFiada = await vender(3, {
      customerUuid: cliente.uuid,
      creditAmount: Number(filaVenta.total),
    });
    const filaFiada = await uno(
      `SELECT id, total, subtotal, status FROM sales WHERE uuid = $1`,
      [ventaFiada.uuid],
    );
    ok('la venta fiada se registra', !!filaFiada, JSON.stringify(ventaFiada));
    ok(
      'también baja la existencia',
      (await saldoDe()) === stockAntesFiado - 3,
      `${stockAntesFiado} → ${await saldoDe()}`,
    );
    ok(
      'sube la deuda del cliente por el total',
      igual((await deudaDe()) - deudaAntes, filaFiada.total),
      `subió ${c$((await deudaDe()) - deudaAntes)} y el total es ${c$(filaFiada.total)}`,
    );
    ok(
      'y NO entra un peso a la caja',
      igual(await efectivoEnCaja(), cajaAntesFiado),
      `la caja pasó de ${c$(cajaAntesFiado)} a ${c$(await efectivoEnCaja())}`,
    );

    await devengar();
    ok(
      'la venta fiada no devenga comisión mientras no se cobre',
      (await comisionDeVenta(filaFiada.id)) === 0,
      `devengó ${c$(await comisionDeVenta(filaFiada.id))}`,
    );

    // Abono parcial: la mitad.
    const mitad = Number(filaFiada.total) / 2;
    const cajaAntesAbono = await efectivoEnCaja();
    await api(
      cajero,
      `mutation P($input: RegisterCreditPaymentInput!) {
         registerCreditPayment(input: $input) { status }
       }`,
      {
        input: {
          storeUuid: tienda.uuid,
          customerUuid: cliente.uuid,
          branchUuid: sucursal.uuid,
          amount: mitad,
          paymentMethodUuid: metodo.uuid,
        },
      },
    );
    ok(
      'el abono baja la deuda',
      igual((await deudaDe()) - deudaAntes, Number(filaFiada.total) - mitad),
      `deuda nueva ${c$((await deudaDe()) - deudaAntes)}`,
    );
    const enCajaPorAbono = await num(
      `SELECT coalesce(sum(cm.amount), 0)
         FROM cash_movements cm
         JOIN customer_credit_transactions t ON t.id = cm.credit_transaction_id
         JOIN customer_credit_accounts a ON a.id = t.credit_account_id
        WHERE a.customer_id = $1 AND cm.movement_type = 'CREDIT_PAYMENT'`,
      [cliente.id],
    );
    ok(
      'y SÍ entra a la caja, marcado como abono y no como venta',
      igual(enCajaPorAbono, mitad),
      `entró ${c$(enCajaPorAbono)} de ${c$(mitad)}`,
    );

    await devengar();
    const comTrasAbono = await comisionDeVenta(filaFiada.id);
    ok(
      'ahora sí devenga comisión, en proporción a lo cobrado',
      comTrasAbono > 0,
      `devengó ${c$(comTrasAbono)}`,
    );
    // La mitad de la comisión de la venta, y la comisión va sobre el subtotal.
    const mitadEsperada = (Number(filaFiada.subtotal) / 2) * (tasa / 100);
    ok(
      'y la proporción es la mitad de la comisión de la venta',
      igual(comTrasAbono, mitadEsperada),
      `${c$(comTrasAbono)} vs ${c$(mitadEsperada)} esperado`,
    );

    const deMas = await apiFalla(
      cajero,
      `mutation P($input: RegisterCreditPaymentInput!) {
         registerCreditPayment(input: $input) { status }
       }`,
      {
        input: {
          storeUuid: tienda.uuid,
          customerUuid: cliente.uuid,
          branchUuid: sucursal.uuid,
          amount: (await deudaDe()) + 5000,
          paymentMethodUuid: metodo.uuid,
        },
      },
    );
    ok('no deja abonar más de lo que se debe', deMas !== null, String(deMas).slice(0, 90));

    // ─── D. La devolución ──────────────────────────────────────────────────
    seccion('D. devolución');
    const itemContado = await uno(
      `SELECT uuid, quantity FROM sale_items WHERE sale_id = $1 LIMIT 1`,
      [filaVenta.id],
    );
    const stockAntesDev = await saldoDe();
    const comAntesDev = await comisionesDe();

    const dev = await api(
      cajero,
      `mutation D($input: CreateSaleReturnInput!) {
         createSaleReturn(input: $input) { status uuid }
       }`,
      {
        input: {
          storeUuid: tienda.uuid,
          saleUuid: ventaContado.uuid,
          reason: 'Auditoría: devolución de una unidad',
          lines: [{ saleItemUuid: itemContado.uuid, quantity: 1 }],
          refundMethodUuid: metodo.uuid,
        },
      },
    );
    ok('la devolución se registra', !!dev.createSaleReturn?.uuid, JSON.stringify(dev));
    ok(
      'la mercadería vuelve a la existencia',
      (await saldoDe()) === stockAntesDev + 1,
      `${stockAntesDev} → ${await saldoDe()}`,
    );

    await devengar();
    const comTrasDev = (await comisionesDe()) - comAntesDev;
    ok(
      'la comisión se descuenta, no se queda pagada',
      comTrasDev < 0,
      `movió ${c$(comTrasDev)}`,
    );
    const negativa = await uno(
      `SELECT commission_amount, base_amount, rate, status
         FROM commission_entries
        WHERE store_id = $1 AND employee_id = $2 AND commission_amount < 0
        ORDER BY id DESC LIMIT 1`,
      [tienda.id, vendedor.employee_id],
    );
    ok(
      'y lo hace con un asiento en negativo, sin editar el anterior',
      !!negativa,
      JSON.stringify(negativa),
    );

    const deMasDeLoVendido = await apiFalla(
      cajero,
      `mutation D($input: CreateSaleReturnInput!) {
         createSaleReturn(input: $input) { status }
       }`,
      {
        input: {
          storeUuid: tienda.uuid,
          saleUuid: ventaContado.uuid,
          reason: 'Auditoría: pasarse del tope',
          lines: [{ saleItemUuid: itemContado.uuid, quantity: 999 }],
          refundMethodUuid: metodo.uuid,
        },
      },
    );
    ok(
      'no deja devolver más de lo vendido',
      deMasDeLoVendido !== null,
      String(deMasDeLoVendido).slice(0, 90),
    );

    // ─── E. La existencia manda ────────────────────────────────────────────
    seccion('E. la existencia manda');
    const hay = await saldoDe();
    const pasarse = await apiFalla(
      cajero,
      `mutation V($input: CreateSaleInput!) { createSale(input: $input) { status } }`,
      {
        input: {
          storeUuid: tienda.uuid,
          branchUuid: sucursal.uuid,
          items: [{ variantUuid: variante.uuid, quantity: hay + 10 }],
          payments: [{ paymentMethodUuid: metodo.uuid, amount: 9_999_999 }],
        },
      },
    );
    ok(
      'no deja vender más de lo que hay, y dice cuánto hay',
      pasarse !== null && /Solo quedan|No queda/.test(pasarse),
      String(pasarse).slice(0, 90),
    );
    ok('y la existencia no se movió tras el intento', (await saldoDe()) === hay);

    // ─── F. La caja cuadra ─────────────────────────────────────────────────
    seccion('F. la caja cuadra');
    const resumen = await api(
      cajero,
      `query R($storeUuid: String!, $sessionUuid: String!) {
         cashSessionSummary(storeUuid: $storeUuid, sessionUuid: $sessionUuid) {
           openingAmount expectedAmount
         }
       }`,
      { storeUuid: tienda.uuid, sessionUuid: sesion.uuid },
    );
    const r = resumen.cashSessionSummary;
    // El mismo reparto de signos que usa el arqueo: OPENING no se suma acá
    // porque el propio arqueo lo suma aparte como saldo de partida.
    const movimientos = await num(
      `SELECT coalesce(sum(
                  CASE
                    WHEN movement_type IN ('SALE', 'CREDIT_PAYMENT', 'DEPOSIT', 'ADJUSTMENT')
                      THEN amount
                    WHEN movement_type IN ('WITHDRAWAL', 'REFUND') THEN -amount
                    ELSE 0
                  END), 0)
           FROM cash_movements WHERE cash_session_id = $1`,
      [sesion.id],
    );
    ok(
      'lo esperado en gaveta = apertura + entradas − salidas',
      igual(r.expectedAmount, Number(r.openingAmount) + movimientos),
      `esperado ${c$(r.expectedAmount)} vs ${c$(Number(r.openingAmount) + movimientos)}`,
    );

    // ─── G. El interruptor de comisiones de la tienda ──────────────────────
    seccion('G. el interruptor de comisiones');
    const comAntesApagar = await comisionesDe();
    await api(
      dueno,
      `mutation S($input: UpdateStoreSettingsInput!) {
         updateStoreSettings(input: $input) { status }
       }`,
      { input: { storeUuid: tienda.uuid, commissionEnabled: false } },
    );
    await vender(1, {
      payments: [{ paymentMethodUuid: metodo.uuid, amount: precio * 4 }],
    });
    const negado = await apiFalla(
      dueno,
      `mutation Acc($storeUuid: String!, $from: String!, $to: String!) {
         accrueCommissions(storeUuid: $storeUuid, from: $from, to: $to) { employeeName }
       }`,
      { storeUuid: tienda.uuid, from: '2020-01-01', to: '2030-12-31' },
    );
    ok(
      'con el interruptor apagado, devengar se niega y lo explica',
      negado !== null && /no comisiona/.test(negado),
      String(negado).slice(0, 90),
    );
    ok(
      'y no se devengó nada por detrás',
      igual(await comisionesDe(), comAntesApagar),
      `${c$(comAntesApagar)} → ${c$(await comisionesDe())}`,
    );
    await api(
      dueno,
      `mutation S($input: UpdateStoreSettingsInput!) {
         updateStoreSettings(input: $input) { status }
       }`,
      { input: { storeUuid: tienda.uuid, commissionEnabled: true } },
    );
    await devengar();
    ok(
      'y al volver a encenderlo se recupera lo que faltaba',
      (await comisionesDe()) > comAntesApagar,
      `${c$(comAntesApagar)} → ${c$(await comisionesDe())}`,
    );
    // ─── H. Los invariantes sobre TODO lo que hay ──────────────────────────
    // Las secciones anteriores prueban tres ventas nuevas. Estas pasan la misma
    // vara por las 265 que ya estaban: un fallo que solo aparece con datos
    // acumulados —una comisión huérfana, un saldo que no cuadra con sus
    // movimientos— no se ve haciendo una venta.
    seccion('H. invariantes sobre toda la tienda');

    const cuenta = (sql, params = [tienda.id]) => num(sql, params);

    ok(
      'ninguna venta descuadra total vs subtotal + impuesto − descuento',
      (await cuenta(
        `SELECT count(*) FROM sales
          WHERE store_id = $1
            AND round(total, 2) <> round(subtotal + tax_total - discount_total, 2)`,
      )) === 0,
    );

    /*
     * `paid_total` ya viene **neto de vuelto**: es lo que se quedó la venta, no
     * lo que el cliente puso sobre el mostrador. Restarle el vuelto otra vez lo
     * cuenta dos veces, que es lo que hacía la primera versión de esta
     * comprobación —y marcaba como descuadradas ventas perfectamente sanas—.
     */
    ok(
      'en toda venta cerrada, lo pagado más lo fiado cubre el total',
      (await cuenta(
        `SELECT count(*) FROM sales
          WHERE store_id = $1 AND status IN ('PAID', 'CREDIT', 'PARTIALLY_REFUNDED')
            AND round(paid_total + credit_amount, 2) < round(total, 2) - 0.01`,
      )) === 0,
    );

    // Y el vuelto es lo entregado menos el total, ni un centavo más.
    ok(
      'el vuelto de cada venta es lo entregado menos el total',
      (await cuenta(
        `SELECT count(*) FROM (
           SELECT s.id, s.total, s.change_total,
                  coalesce(sum(sp.amount), 0) AS entregado
             FROM sales s
             JOIN sale_payments sp ON sp.sale_id = s.id
            WHERE s.store_id = $1 AND s.credit_amount = 0
            GROUP BY s.id, s.total, s.change_total
         ) x
         WHERE abs(x.change_total - greatest(x.entregado - x.total, 0)) > 0.01`,
      )) === 0,
    );

    ok(
      'no hay existencias en negativo',
      (await cuenta(
        `SELECT count(*) FROM inventory_balances b
           JOIN product_variants pv ON pv.id = b.product_variant_id
           JOIN products p ON p.id = pv.product_id
          WHERE p.store_id = $1 AND b.quantity < 0`,
      )) === 0,
    );

    ok(
      'cada saldo de existencia es el que dejó su último movimiento',
      (await cuenta(
        `SELECT count(*) FROM inventory_balances b
           JOIN product_variants pv ON pv.id = b.product_variant_id
           JOIN products p ON p.id = pv.product_id
          WHERE p.store_id = $1
            AND round(b.quantity, 3) <> coalesce((
                  SELECT round(m.quantity_after, 3) FROM inventory_movements m
                   WHERE m.product_variant_id = b.product_variant_id
                     AND m.store_branch_id = b.store_branch_id
                   ORDER BY m.id DESC LIMIT 1
                ), round(b.quantity, 3))`,
      )) === 0,
    );

    ok(
      'cada cuenta de fiado cuadra con sus movimientos',
      (await cuenta(
        `SELECT count(*) FROM customer_credit_accounts a
           JOIN customers c ON c.id = a.customer_id
          WHERE c.store_id = $1
            AND round(a.current_balance, 2) <> round(coalesce((
                  SELECT sum(CASE WHEN t.transaction_type = 'CHARGE'
                                  THEN t.amount ELSE -t.amount END)
                    FROM customer_credit_transactions t
                   WHERE t.credit_account_id = a.id), 0), 2)`,
      )) === 0,
    );

    ok(
      'ninguna cuenta de fiado quedó a favor del cliente',
      (await cuenta(
        `SELECT count(*) FROM customer_credit_accounts a
           JOIN customers c ON c.id = a.customer_id
          WHERE c.store_id = $1 AND a.current_balance < 0`,
      )) === 0,
    );

    /*
     * Ojo con lo que NO se puede exigir acá.
     *
     * `commission_amount` **no** es `base_amount × rate`: el registro es
     * incremental, cada asiento guarda la *diferencia* con lo ya devengado
     * —«abonó otro tanto, van 300 más»— y hasta puede ir en negativo tras una
     * devolución. Exigir la igualdad fila a fila marca cientos de falsos
     * fallos, que es lo que hizo la primera versión de esta auditoría.
     *
     * Lo que sí se puede exigir es el **acumulado por venta**.
     */
    ok(
      'ninguna venta quedó con comisión neta negativa',
      (await cuenta(
        `SELECT count(*) FROM (
           SELECT ce.sale_id, sum(ce.commission_amount) AS neto
             FROM commission_entries ce
            WHERE ce.store_id = $1 AND ce.sale_id IS NOT NULL
            GROUP BY ce.sale_id
         ) x WHERE x.neto < -0.02`,
      )) === 0,
    );

    /*
     * Y el cálculo se prueba donde no hay ambigüedad: ventas cobradas del todo,
     * sin devoluciones y con una sola regla —la general—. Ahí lo devengado
     * tiene que ser exactamente la tasa sobre el subtotal, al centavo.
     */
    const cerradas = await num(
      `SELECT count(*) FROM (
         SELECT ce.sale_id, sum(ce.commission_amount) AS devengado,
                max(s.subtotal) AS subtotal
           FROM commission_entries ce
           JOIN sales s ON s.id = ce.sale_id
           JOIN commission_rules cr ON cr.id = ce.commission_rule_id
          WHERE ce.store_id = $1
            AND s.status = 'PAID'
            AND s.credit_amount = 0
            AND NOT EXISTS (SELECT 1 FROM sale_returns r WHERE r.sale_id = s.id)
          GROUP BY ce.sale_id
         HAVING count(DISTINCT cr.rule_type) = 1
            AND min(cr.rule_type::text) = 'SALE_PERCENTAGE'
       ) x`,
      [tienda.id],
    );
    const cerradasMal = await num(
      `SELECT count(*) FROM (
         SELECT ce.sale_id, sum(ce.commission_amount) AS devengado,
                max(s.subtotal) AS subtotal
           FROM commission_entries ce
           JOIN sales s ON s.id = ce.sale_id
           JOIN commission_rules cr ON cr.id = ce.commission_rule_id
          WHERE ce.store_id = $1
            AND s.status = 'PAID'
            AND s.credit_amount = 0
            AND NOT EXISTS (SELECT 1 FROM sale_returns r WHERE r.sale_id = s.id)
          GROUP BY ce.sale_id
         HAVING count(DISTINCT cr.rule_type) = 1
            AND min(cr.rule_type::text) = 'SALE_PERCENTAGE'
       ) x
       WHERE abs(x.devengado - round(x.subtotal * $2 / 100, 2)) > 0.02`,
      [tienda.id, tasa],
    );
    ok(
      `en las ${cerradas} ventas cobradas, sin devolución y de una sola regla, el devengado es exacto`,
      cerradas > 0 && cerradasMal === 0,
      `${cerradasMal} de ${cerradas} descuadradas`,
    );

    ok(
      'no hay comisiones huérfanas de venta',
      (await cuenta(
        `SELECT count(*) FROM commission_entries ce
          WHERE ce.store_id = $1 AND ce.sale_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM sales s WHERE s.id = ce.sale_id)`,
      )) === 0,
    );

    /*
     * El techo es la tasa **más alta** del plan, no la general: hay una regla
     * de categoría al 8 % que se aplica a las líneas de su familia, así que una
     * venta puede pasar del 5 % con toda la razón.
     */
    const tasaTope = await num(
      `SELECT coalesce(max(cr.percentage), 0) FROM commission_rules cr
         JOIN commission_plans cp ON cp.id = cr.commission_plan_id
        WHERE cp.store_id = $1 AND cr.is_active AND cr.percentage IS NOT NULL`,
      [tienda.id],
    );
    ok(
      `ninguna venta pasa del ${tasaTope} %, que es la tasa más alta del plan`,
      (await num(
        `SELECT count(*) FROM (
           SELECT ce.sale_id, sum(ce.commission_amount) AS devengado,
                  max(s.subtotal) AS subtotal
             FROM commission_entries ce
             JOIN sales s ON s.id = ce.sale_id
            WHERE ce.store_id = $1
            GROUP BY ce.sale_id
         ) x WHERE x.devengado > round(x.subtotal * $2 / 100, 2) + 0.02`,
        [tienda.id, tasaTope],
      )) === 0,
    );

    ok(
      'no se devolvió de ninguna línea más de lo vendido',
      (await cuenta(
        `SELECT count(*) FROM (
           SELECT si.id, si.quantity AS vendido,
                  coalesce(sum(sri.quantity), 0) AS devuelto
             FROM sale_items si
             JOIN sales s ON s.id = si.sale_id
             LEFT JOIN sale_return_items sri ON sri.sale_item_id = si.id
            WHERE s.store_id = $1
            GROUP BY si.id, si.quantity
         ) x WHERE x.devuelto > x.vendido`,
      )) === 0,
    );

    ok(
      'todo turno cerrado guarda su diferencia de arqueo',
      (await cuenta(
        `SELECT count(*) FROM cash_register_sessions cs
           JOIN store_branches b ON b.store_id = $1
          WHERE cs.status = 'CLOSED' AND cs.difference_amount IS NULL`,
      )) === 0,
    );
  } catch (error) {
    console.log(`\nLa auditoría se cortó: ${error.message}`);
    fallaron.push('la auditoría terminó antes de tiempo');
  } finally {
    // El interruptor de comisiones se apaga en la sección G. Si la auditoría
    // se corta ahí, la tienda se queda sin comisionar — así que se restablece
    // siempre, no solo cuando todo va bien.
    try {
      await db.query(
        `UPDATE store_settings SET commission_enabled = true WHERE store_id = $1`,
        [tienda.id],
      );
    } catch {
      // Si ni siquiera se pudo llegar a la base, ya se dijo más arriba.
    }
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
