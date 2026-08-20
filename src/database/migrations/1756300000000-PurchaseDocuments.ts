import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Numeración de los documentos de compra.
 *
 * Cuatro valores nuevos en `document_type`, y **hacen falta los cuatro**:
 * `document_sequences` se indexa por `(store_id, store_branch_id,
 * document_type)`, así que reutilizar `ORDER` para el pedido de compra lo
 * pondría a compartir contador con el pedido de venta. Las dos series
 * avanzarían intercaladas y ninguna de las dos sería una serie.
 *
 * `RECEIPT` tampoco vale para la recepción de mercadería: ese es el recibo de
 * venta del punto de venta.
 */
export class PurchaseDocuments1756300000000 implements MigrationInterface {
  name = 'PurchaseDocuments1756300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const value of [
      'PURCHASE_ORDER',
      'PURCHASE_RECEIPT',
      'PURCHASE_INVOICE',
      'PURCHASE_RETURN',
    ]) {
      await queryRunner.query(
        `ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS '${value}';`,
      );
    }

    // La lista de lo que hay que pagar se ordena por vencimiento y se filtra
    // por proveedor. Sin estos índices, cada apertura recorre la tabla entera.
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_purchases_due"
         ON "purchases" ("store_id", "due_date");`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_purchases_supplier"
         ON "purchases" ("supplier_id", "created_at" DESC);`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_supplier_tx_account_date"
         ON "supplier_account_transactions" ("supplier_account_id", "created_at" DESC);`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_supplier_tx_account_date";`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_purchases_supplier";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_purchases_due";`);
    // Los valores del enum no se quitan: Postgres no lo permite sin recrear el
    // tipo, y hacerlo con filas que los usan las dejaría huérfanas.
  }
}
