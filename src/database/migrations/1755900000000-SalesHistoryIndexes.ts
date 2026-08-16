import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Índices para el historial de ventas del dueño. Ver docs/sales-history.md.
 *
 * Ese módulo recorre meses y días: "los meses con actividad", "las ventas del
 * 13 de abril", "los abonos de ese día". Todas esas consultas filtran por
 * tienda y por rango de fechas, y hoy **ninguna tabla tiene índice sobre una
 * fecha**: el listado de meses recorre la tabla entera de ventas.
 *
 * Con un año de una pulpería no se nota. Con varias tiendas y dos años de
 * historia, el dueño abre la pantalla y espera.
 *
 * `completed_at` y no `created_at` porque es la fecha que define el día para
 * este módulo: el momento en que se movió el dinero, no cuando se abrió el
 * ticket. Los NULL (ventas sin completar) entran igual en el índice y no
 * estorban.
 */
export class SalesHistoryIndexes1755900000000 implements MigrationInterface {
  name = 'SalesHistoryIndexes1755900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Recorrido principal: ventas de una tienda dentro de un rango.
    await queryRunner.query(`
      CREATE INDEX "idx_sales_store_completed"
        ON "sales" ("store_id", "completed_at");
    `);

    // Mismo recorrido cuando el dueño filtra por sucursal.
    await queryRunner.query(`
      CREATE INDEX "idx_sales_branch_completed"
        ON "sales" ("store_branch_id", "completed_at");
    `);

    // El desglose del día por quién registró la venta.
    await queryRunner.query(`
      CREATE INDEX "idx_sales_created_by_completed"
        ON "sales" ("created_by", "completed_at");
    `);

    // Los abonos a fiado son la otra corriente del historial: entran a caja sin
    // ser venta. Se listan por sucursal y fecha.
    await queryRunner.query(`
      CREATE INDEX "idx_credit_tx_branch_created"
        ON "customer_credit_transactions" ("store_branch_id", "created_at");
    `);

    // Las devoluciones restan de ambos lados del historial.
    await queryRunner.query(`
      CREATE INDEX "idx_sale_returns_store_created"
        ON "sale_returns" ("store_id", "created_at");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "idx_sale_returns_store_created";
      DROP INDEX IF EXISTS "idx_credit_tx_branch_created";
      DROP INDEX IF EXISTS "idx_sales_created_by_completed";
      DROP INDEX IF EXISTS "idx_sales_branch_completed";
      DROP INDEX IF EXISTS "idx_sales_store_completed";
    `);
  }
}
