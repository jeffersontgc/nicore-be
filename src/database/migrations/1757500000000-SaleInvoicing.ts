import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Factura con serie por sucursal y autorización DGI (docs/dgi-nicaragua.md,
 * DT 09-2007).
 *
 * - `store_branches`: serie de facturación y autorización (número y fecha).
 *   Índice único parcial `(store_id, invoice_series)`: ignora `deleted_at` a
 *   propósito, para que una sucursal borrada no libere su serie.
 * - `sales`: copia de la serie y de la autorización vigentes al emitir, para que
 *   una reimpresión muestre lo mismo que el original.
 *
 * Sin backfill: toda venta existente es `RECEIPT`, así que el CHECK pasa.
 * `INVOICE` ya existe en el enum `document_type`.
 */
export class SaleInvoicing1757500000000 implements MigrationInterface {
  name = 'SaleInvoicing1757500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "store_branches"
        ADD COLUMN "invoice_series" varchar(5) NULL,
        ADD COLUMN "dgi_authorization_number" varchar(50) NULL,
        ADD COLUMN "dgi_authorization_date" date NULL;
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_store_branches_invoice_series"
        ON "store_branches" ("store_id", "invoice_series")
        WHERE "invoice_series" IS NOT NULL;
    `);
    await queryRunner.query(`
      ALTER TABLE "sales"
        ADD COLUMN "invoice_series" varchar(5) NULL,
        ADD COLUMN "dgi_authorization_number" varchar(50) NULL,
        ADD COLUMN "dgi_authorization_date" date NULL;
    `);
    await queryRunner.query(`
      ALTER TABLE "sales"
        ADD CONSTRAINT "CHK_sales_invoice_series"
        CHECK ("document_type" <> 'INVOICE' OR "invoice_series" IS NOT NULL);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sales" DROP CONSTRAINT IF EXISTS "CHK_sales_invoice_series"`,
    );
    await queryRunner.query(`
      ALTER TABLE "sales"
        DROP COLUMN IF EXISTS "dgi_authorization_date",
        DROP COLUMN IF EXISTS "dgi_authorization_number",
        DROP COLUMN IF EXISTS "invoice_series";
    `);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "UQ_store_branches_invoice_series"`,
    );
    await queryRunner.query(`
      ALTER TABLE "store_branches"
        DROP COLUMN IF EXISTS "dgi_authorization_date",
        DROP COLUMN IF EXISTS "dgi_authorization_number",
        DROP COLUMN IF EXISTS "invoice_series";
    `);
  }
}
