import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Los índices que hacen instantánea la búsqueda global.
 *
 * ─── Por qué trigramas y no texto completo ──────────────────────────────────
 *
 * `to_tsvector` busca **palabras enteras**, y en un mostrador nadie escribe
 * palabras enteras: se teclea «marti» para encontrar el martillo, «274» para
 * la venta V-000274 y medio código de barras porque la pistola falló. Todo eso
 * es `ILIKE '%algo%'`, que sin índice obliga a leer la table entera y con un
 * índice GIN de trigramas se resuelve sin tocarla.
 *
 * La diferencia no se nota con treinta productos; se nota con treinta mil, que
 * es donde esta pantalla tiene que seguir contestando mientras alguien escribe.
 *
 * ─── Dos familias de índice ─────────────────────────────────────────────────
 *
 * - **Trigrama (GIN)** sobre lo que se busca por dentro: nombres, descripciones
 *   y los números de documento, porque se teclea el final («274») y no el
 *   principio.
 * - **Sobre expresión** para los nombres partidos en dos columnas. Un cliente
 *   se guarda como `firstname` + `lastname` o como `business_name`, y quien
 *   busca escribe «roberto cuadra» de corrido: sin indexar la expresión
 *   concatenada, esa búsqueda no puede usar ningún índice.
 *
 * Todos van `CONCURRENTLY`… no: las migraciones corren en transacción y
 * `CONCURRENTLY` no lo permite. En una base con datos esto bloquea escrituras
 * un momento; en las que hay hoy es instantáneo, y cuando haya volumen se crea
 * a mano fuera de horario.
 *
 * Ver docs/global-search.md.
 */
export class SearchIndexes1757300000000 implements MigrationInterface {
  name = 'SearchIndexes1757300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);

    /*
     * `unaccent` no se usa en los índices a propósito.
     *
     * Haría falta una función inmutable propia para poder indexarla, y el
     * beneficio es pequeño: los trigramas ya toleran bien la diferencia, y en
     * el peor caso quien busca «jose» encuentra «José» porque el indexName se
     * guarda casi siempre sin tilde. Meter una función inmutable falsa en un
     * índice es la clase de atajo que rompe un `REINDEX` dos años después.
     */

    const trigramIndexes: Array<[string, string, string]> = [
      // [nombre del índice, tabla, columna]
      ['products_name_trgm_idx', 'products', 'name'],
      ['product_variants_name_trgm_idx', 'product_variants', 'name'],
      ['product_variants_sku_trgm_idx', 'product_variants', 'sku'],
      ['product_barcodes_barcode_trgm_idx', 'product_barcodes', 'barcode'],
      ['sales_number_trgm_idx', 'sales', 'sale_number'],
      ['sales_customer_name_trgm_idx', 'sales', 'customer_name'],
      ['sale_returns_number_trgm_idx', 'sale_returns', 'return_number'],
      ['purchases_number_trgm_idx', 'purchases', 'purchase_number'],
      ['expenses_number_trgm_idx', 'expenses', 'expense_number'],
      ['expenses_description_trgm_idx', 'expenses', 'description'],
      ['deliveries_number_trgm_idx', 'deliveries', 'delivery_number'],
      ['deliveries_recipient_trgm_idx', 'deliveries', 'recipient_name'],
      ['journal_entries_number_trgm_idx', 'journal_entries', 'entry_number'],
      [
        'journal_entries_description_trgm_idx',
        'journal_entries',
        'description',
      ],
      ['accounts_name_trgm_idx', 'accounts', 'name'],
      ['accounts_code_trgm_idx', 'accounts', 'code'],
      ['employees_code_trgm_idx', 'employees', 'employee_code'],
      ['suppliers_code_trgm_idx', 'suppliers', 'supplier_code'],
      ['customers_document_trgm_idx', 'customers', 'identity_document'],
      ['customers_phone_trgm_idx', 'customers', 'phone'],
      ['device_models_model_trgm_idx', 'device_models', 'model'],
    ];

    for (const [indexName, table, column] of trigramIndexes) {
      await queryRunner.query(
        `CREATE INDEX IF NOT EXISTS "${indexName}"
           ON "${table}" USING gin ("${column}" gin_trgm_ops)`,
      );
    }

    /*
     * Los nombres partidos en dos columnas.
     *
     * Quien busca escribe «roberto cuadra» de corrido, y eso no casa contra
     * `firstname` ni contra `lastname` por separado. Se indexa la expresión
     * completa —la misma que usa la consulta, carácter por carácter— porque un
     * índice sobre expresión solo sirve si la consulta escribe exactamente esa
     * expresión.
     */
    const fullNameIndexes: Array<[string, string]> = [
      ['customers_fullname_trgm_idx', 'customers'],
      ['suppliers_fullname_trgm_idx', 'suppliers'],
      ['employees_fullname_trgm_idx', 'employees'],
    ];
    for (const [indexName, table] of fullNameIndexes) {
      const expression =
        table === 'employees'
          ? `(coalesce("firstname", '') || ' ' || coalesce("lastname", ''))`
          : `(coalesce("business_name", '') || ' ' || coalesce("firstname", '') || ' ' || coalesce("lastname", ''))`;
      await queryRunner.query(
        `CREATE INDEX IF NOT EXISTS "${indexName}"
           ON "${table}" USING gin (${expression} gin_trgm_ops)`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const everyIndex = [
      'products_name_trgm_idx',
      'product_variants_name_trgm_idx',
      'product_variants_sku_trgm_idx',
      'product_barcodes_barcode_trgm_idx',
      'sales_number_trgm_idx',
      'sales_customer_name_trgm_idx',
      'sale_returns_number_trgm_idx',
      'purchases_number_trgm_idx',
      'expenses_number_trgm_idx',
      'expenses_description_trgm_idx',
      'deliveries_number_trgm_idx',
      'deliveries_recipient_trgm_idx',
      'journal_entries_number_trgm_idx',
      'journal_entries_description_trgm_idx',
      'accounts_name_trgm_idx',
      'accounts_code_trgm_idx',
      'employees_code_trgm_idx',
      'suppliers_code_trgm_idx',
      'customers_document_trgm_idx',
      'customers_phone_trgm_idx',
      'device_models_model_trgm_idx',
      'customers_fullname_trgm_idx',
      'suppliers_fullname_trgm_idx',
      'employees_fullname_trgm_idx',
    ];
    for (const indexName of everyIndex) {
      await queryRunner.query(`DROP INDEX IF EXISTS "${indexName}"`);
    }
  }
}
