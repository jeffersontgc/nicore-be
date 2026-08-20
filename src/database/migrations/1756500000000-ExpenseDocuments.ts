import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Numeración y consultas de los gastos.
 *
 * `EXPENSE` entra en `document_type` con serie propia. No es un documento
 * fiscal —el papel lo emitió quien cobró— pero sí hace falta numerarlo: un
 * gasto se busca por su número cuando aparece en el arqueo o en el reporte del
 * mes.
 *
 * Los tres índices son las tres formas en que se abre la pantalla: lo que falta
 * pagar por vencimiento, el gasto del mes por fecha, y el reparto por
 * categoría. Sin ellos, cada apertura recorre la tabla entera.
 */
export class ExpenseDocuments1756500000000 implements MigrationInterface {
  name = 'ExpenseDocuments1756500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'EXPENSE';`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_expenses_due"
         ON "expenses" ("store_id", "due_date")
       WHERE "deleted_at" IS NULL;`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_expenses_date"
         ON "expenses" ("store_id", "expense_date" DESC)
       WHERE "deleted_at" IS NULL;`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_expense_items_category"
         ON "expense_items" ("expense_category_id", "expense_id");`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_expense_items_category";`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_expenses_date";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_expenses_due";`);
    // El valor del enum no se quita: Postgres no lo permite sin recrear el
    // tipo, y hacerlo con filas que lo usan las dejaría huérfanas.
  }
}
