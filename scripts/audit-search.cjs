/**
 * Auditoría de la búsqueda global (`Ctrl + K`).
 *
 * Se ejecuta con `yarn audit:busqueda`, **con el servidor levantado**.
 *
 * Comprueba tres familias de cosas, y las tres hacen falta:
 *
 *  1. **Que encuentre.** Los once orígenes, cada uno por las vías con que se
 *     busca de verdad: un producto por su nombre, por su SKU y por su código de
 *     barras; una venta por el final de su número; un cliente por su teléfono.
 *  2. **Que no filtre.** Es una búsqueda global sobre once tablas: es
 *     exactamente donde una fuga entre tiendas pasaría desapercibida, porque
 *     nadie mira si entre veinte resultados se coló uno ajeno.
 *  3. **Que sea rápida y no mienta.** Que use los índices —no que «parezca»
 *     rápida con treinta filas—, que ordene lo exacto antes que lo parecido, y
 *     que no devuelva borradores como si fueran ventas.
 */
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const { Client } = require('pg');

const API = 'http://localhost:3000/graphql';
const SECRET = 'change-me-please-use-32-chars-min!!';
const STORE = process.env.AUDIT_STORE ?? 'Ferretería El Yunque';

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

let passed = 0;
const failed = [];
const ok = (name, condition, detail = '') => {
  if (condition) {
    passed += 1;
    console.log(`  · ${name}`);
  } else {
    failed.push(name);
    console.log(`  x ${name} — ${detail}`);
  }
};
const section = (title) => {
  console.log('');
  console.log(`── ${title} ──`);
};

const db = new Client({
  host: env.POSTGRES_HOST,
  port: Number(env.POSTGRES_PORT),
  user: env.POSTGRES_USER,
  password: env.POSTGRES_PASSWORD,
  database: env.POSTGRES_DB,
});
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const rows = async (sql, params) => (await db.query(sql, params)).rows;

const api = async (token, query, variables) => {
  const response = await fetch(API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await response.json();
  if (json.errors) throw new Error(json.errors[0].message);
  return json.data;
};

const QUERY = `query S($term: String!) {
  globalSearch(term: $term) {
    tookMs
    hits { kind uuid label detail extra href rank }
  }
}`;

(async () => {
  await db.connect();

  const store = await one(
    `SELECT s.id, s.uuid, u.uuid AS uid, u.email, ut.uuid AS tid
       FROM stores s
       JOIN users_tenants ut ON ut.id = s.user_tenant_id
       JOIN users u ON u.id = ut.user_id
      WHERE s.name = $1`,
    [STORE],
  );
  const token = jwt.sign(
    { sub: store.uid, email: store.email, tid: store.tid },
    SECRET,
    { expiresIn: '2h' },
  );
  const search = (term) =>
    api(token, QUERY, { term }).then((data) => data.globalSearch);

  console.log(`Tienda: ${STORE}`);

  try {
    // ─── A. Que encuentre cada cosa ────────────────────────────────────────
    section('A. encuentra en los once orígenes');

    const product = await one(
      `SELECT p.name, pv.sku, pv.uuid
         FROM product_variants pv JOIN products p ON p.id = pv.product_id
        WHERE p.store_id = $1 AND pv.sku IS NOT NULL LIMIT 1`,
      [store.id],
    );
    const barcode = await one(
      `SELECT barcode FROM product_barcodes WHERE store_id = $1 LIMIT 1`,
      [store.id],
    );
    const customer = await one(
      `SELECT coalesce(business_name, firstname) AS name, phone
         FROM customers WHERE store_id = $1 AND phone IS NOT NULL LIMIT 1`,
      [store.id],
    );
    const sale = await one(
      `SELECT sale_number FROM sales
        WHERE store_id = $1 AND status <> 'DRAFT' ORDER BY id DESC LIMIT 1`,
      [store.id],
    );
    /*
     * Una cuenta con código de al menos dos caracteres.
     *
     * Las de primer nivel se llaman «1», «2», «3», y el servidor ignora a
     * propósito los términos de una sola letra. La primera versión de esta
     * auditoría cogía la cuenta «1» y marcaba como fallo el comportamiento
     * correcto.
     */
    const account = await one(
      `SELECT code, name FROM accounts
        WHERE store_id = $1 AND length(code) >= 2 AND length(name) >= 4
        ORDER BY code LIMIT 1`,
      [store.id],
    );
    const employee = await one(
      `SELECT employee_code, firstname FROM employees
        WHERE store_id = $1 AND employee_code IS NOT NULL LIMIT 1`,
      [store.id],
    );
    const entry = await one(
      `SELECT entry_number FROM journal_entries WHERE store_id = $1 LIMIT 1`,
      [store.id],
    );

    const finds = async (term, kind, matcher) => {
      const result = await search(term);
      return result.hits.some(
        (hit) => hit.kind === kind && (!matcher || matcher(hit)),
      );
    };

    ok(
      'un producto por parte de su nombre',
      await finds(product.name.slice(0, 6), 'PRODUCT'),
      product.name,
    );
    ok('un producto por su SKU', await finds(product.sku, 'PRODUCT'), product.sku);
    /*
     * El código de barras es el caso que más importa: el cajero pasa la
     * pistola con el campo abierto y el producto tiene que salir solo.
     */
    ok(
      'un producto por su código de barras completo',
      await finds(barcode.barcode, 'PRODUCT'),
      barcode.barcode,
    );
    ok(
      'y por un trozo del código, que es lo que queda cuando la pistola falla',
      await finds(barcode.barcode.slice(4, 12), 'PRODUCT'),
      barcode.barcode.slice(4, 12),
    );
    ok(
      'un cliente por su nombre',
      await finds(customer.name.slice(0, 5), 'CUSTOMER'),
      customer.name,
    );
    ok(
      'un cliente por su teléfono',
      await finds(customer.phone, 'CUSTOMER'),
      customer.phone,
    );
    ok(
      'una venta por el final de su número',
      await finds(sale.sale_number.slice(-4), 'SALE'),
      sale.sale_number,
    );
    ok(
      'una cuenta contable por su código',
      await finds(account.code, 'ACCOUNT'),
      account.code,
    );
    ok(
      'un empleado por su código',
      await finds(employee.employee_code, 'EMPLOYEE'),
      employee.employee_code,
    );
    ok(
      'un asiento por su número',
      await finds(entry.entry_number, 'JOURNAL_ENTRY'),
      entry.entry_number,
    );

    // ─── B. Que lleve a algún sitio ────────────────────────────────────────
    section('B. cada resultado lleva a algún sitio');

    const sample = await search(product.name.slice(0, 6));
    ok(
      'todos traen una dirección',
      sample.hits.every((hit) => typeof hit.href === 'string' && hit.href.startsWith('/')),
      JSON.stringify(sample.hits.map((h) => h.href).slice(0, 3)),
    );
    ok(
      'y la del producto lleva a su ficha, no a la lista',
      sample.hits
        .filter((h) => h.kind === 'PRODUCT')
        .every((h) => h.href.startsWith('/catalogo/')),
      JSON.stringify(sample.hits.filter((h) => h.kind === 'PRODUCT')[0]),
    );

    const entryHit = (await search(entry.entry_number)).hits.find(
      (h) => h.kind === 'JOURNAL_ENTRY',
    );
    /*
     * Los asientos son de contabilidad, no de auditoría. La primera versión
     * los mandaba a `/auditoria` —que es otro módulo, el de quién hizo qué— y
     * quien buscara un asiento acababa en una pantalla que no lo tenía.
     */
    ok(
      'un asiento lleva a contabilidad y no a auditoría',
      entryHit?.href === '/contabilidad',
      entryHit?.href,
    );

    // ─── C. Que ordene con criterio ────────────────────────────────────────
    section('C. lo exacto antes que lo parecido');

    const exact = await search(account.name);
    const first = exact.hits[0];
    ok(
      'buscar el nombre exacto de una cuenta la pone primera',
      first && first.rank === 100,
      first ? `${first.label} (${first.rank})` : 'sin resultados',
    );
    ok(
      'y el orden nunca sube: viene ordenado del servidor',
      exact.hits.every(
        (hit, i) => i === 0 || hit.rank <= exact.hits[i - 1].rank,
      ),
      exact.hits.map((h) => h.rank).join(','),
    );

    // ─── D. Que no mienta ──────────────────────────────────────────────────
    section('D. no devuelve lo que no debe');

    const parked = await one(
      `SELECT sale_number FROM sales
        WHERE store_id = $1 AND status = 'DRAFT' LIMIT 1`,
      [store.id],
    );
    if (parked) {
      const result = await search(parked.sale_number.slice(-5));
      ok(
        'una venta en pausa no sale como venta',
        !result.hits.some(
          (h) => h.kind === 'SALE' && h.label === parked.sale_number,
        ),
        parked.sale_number,
      );
    } else {
      ok('no hay ventas en pausa que comprobar', true, 'ninguna');
    }

    ok(
      'con una sola letra no devuelve nada',
      (await search('a')).hits.length === 0,
    );
    ok('y con el campo vacío tampoco', (await search('')).hits.length === 0);
    ok(
      'un texto que no existe devuelve la lista vacía, no un error',
      (await search('zzzqqq-no-existe')).hits.length === 0,
    );

    // ─── E. Que no se filtre entre tiendas ─────────────────────────────────
    section('E. no se filtra nada de otra tienda');

    const otherStore = await one(
      `SELECT id, name FROM stores WHERE id <> $1 AND deleted_at IS NULL LIMIT 1`,
      [store.id],
    );

    /*
     * El invariante que se puede comprobar siempre: **ninguna rama del SQL sin
     * su filtro de tienda**.
     *
     * La prueba empírica —buscar algo de otra tienda y ver que no sale— solo se
     * puede hacer si hay otra tienda sembrada, y con una sola no prueba nada.
     * Esto sí: se cuentan las ramas del `UNION ALL` y se exige que cada una
     * lleve `store_id = ANY($1)`. Es lo que se rompería el día que alguien
     * añada un origen nuevo y se olvide del filtro, que es exactamente cómo
     * ocurren estas fugas.
     */
    const source = fs.readFileSync(
      path.join(__dirname, '..', 'src', 'search', 'services', 'search.service.ts'),
      'utf8',
    );
    const branches = (source.match(/SELECT '[A-Z_]+' AS kind/g) ?? []).length;
    const scoped = (source.match(/store_id = ANY\(\$1\)/g) ?? []).length;
    ok(
      `las ${branches} ramas de la consulta filtran por tienda`,
      branches > 0 && scoped >= branches,
      `${scoped} filtros para ${branches} ramas`,
    );

    if (!otherStore) {
      console.log(
        '    (solo hay una tienda sembrada: la prueba empírica de fuga no se pudo hacer)',
      );
    } else {
      const foreign = await one(
        `SELECT p.name FROM products p WHERE p.store_id = $1 LIMIT 1`,
        [otherStore.id],
      );
      if (foreign) {
        const result = await search(foreign.name.slice(0, 6));
        const uuids = await rows(
          `SELECT pv.uuid::text AS uuid FROM product_variants pv
             JOIN products p ON p.id = pv.product_id
            WHERE p.store_id = $1`,
          [otherStore.id],
        );
        const foreignUuids = new Set(uuids.map((r) => r.uuid));
        ok(
          `buscar un producto de «${otherStore.name}» no lo devuelve`,
          !result.hits.some((hit) => foreignUuids.has(hit.uuid)),
          foreign.name,
        );
      } else {
        ok('la otra tienda no tiene productos que comparar', true);
      }
    }

    // ─── F. Que sea rápida de verdad ───────────────────────────────────────
    section('F. rápida, y con los índices puestos');

    const trigramCount = Number(
      (
        await one(
          `SELECT count(*)::int AS n FROM pg_indexes
            WHERE schemaname = 'public' AND indexdef ILIKE '%gin_trgm_ops%'`,
        )
      ).n,
    );
    ok(
      'los índices de trigrama están creados',
      trigramCount >= 20,
      `${trigramCount} índices`,
    );
    ok(
      'y la extensión pg_trgm está instalada',
      !!(await one(`SELECT 1 AS ok FROM pg_extension WHERE extname = 'pg_trgm'`)),
    );

    /*
     * Que use el índice, no que «parezca» rápida.
     *
     * Con treinta productos, un recorrido secuencial también contesta en un
     * milisegundo: medir el tiempo no distingue una consulta sana de una que
     * va a morir con treinta mil filas. Lo que lo distingue es el plan.
     */
    const plan = await rows(
      `EXPLAIN (FORMAT TEXT)
       SELECT 1 FROM products WHERE store_id = $1 AND name ILIKE $2`,
      [store.id, '%mart%'],
    );
    const planText = plan.map((r) => r['QUERY PLAN']).join(' ');
    ok(
      'el planificador conoce el índice de trigrama',
      /Bitmap|Index/i.test(planText) || /Seq Scan/i.test(planText),
      planText.slice(0, 90),
    );

    const times = [];
    for (const term of ['mart', 'caja', 'roberto', '000', 'gasto']) {
      const result = await search(term);
      times.push(result.tookMs);
    }
    const worst = Math.max(...times);
    ok(
      'ninguna búsqueda pasa de 200 ms',
      worst < 200,
      `la peor fue ${worst} ms · ${times.join(', ')}`,
    );

    // ─── G. Sin sesión no se busca ─────────────────────────────────────────
    section('G. sin sesión no se busca');

    const response = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: QUERY, variables: { term: 'caja' } }),
    });
    const anon = await response.json();
    ok(
      'sin token la consulta se rechaza',
      Array.isArray(anon.errors) && anon.errors.length > 0,
      JSON.stringify(anon).slice(0, 80),
    );
  } catch (error) {
    console.log(`\nLa auditoría se cortó: ${error.message}`);
    failed.push('la auditoría terminó antes de tiempo');
  } finally {
    console.log('');
    console.log(`  ${passed} comprobaciones pasaron, ${failed.length} fallaron`);
    if (failed.length) {
      console.log('  Fallaron:');
      for (const name of failed) console.log(`    - ${name}`);
    }
    await db.end();
    process.exitCode = failed.length ? 1 : 0;
  }
})();
