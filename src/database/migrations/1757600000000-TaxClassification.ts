import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Clasificación del impuesto (docs/taxes.md, docs/dgi-nicaragua.md filas 6-7).
 *
 * - `taxes.classification`: `GRAVADO | EXENTO | EXONERADO | EXPORTACION`.
 *   Migración: tasa > 0 → `GRAVADO` (default), tasa 0 → `EXENTO`.
 * - `sale_item_taxes.tax_classification` y `purchase_item_taxes.tax_classification`:
 *   snapshot por línea, mismo backfill. Luego se quita el DEFAULT para que un
 *   writer que olvide la columna falle en vez de escribir GRAVADO en silencio.
 *
 * Efecto visible: una factura vieja con línea de impuesto de tasa 0 pasa de
 * "gravado" a "exento" al reimprimirse (era la ambigüedad que se corrige).
 */
export class TaxClassification1757600000000 implements MigrationInterface {
  name = 'TaxClassification1757600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "tax_classification" AS ENUM ('GRAVADO', 'EXENTO', 'EXONERADO', 'EXPORTACION')`,
    );

    await queryRunner.query(`
      ALTER TABLE "taxes"
        ADD COLUMN "classification" "tax_classification" NOT NULL DEFAULT 'GRAVADO';
    `);
    await queryRunner.query(
      `UPDATE "taxes" SET "classification" = 'EXENTO' WHERE "rate" = 0`,
    );

    for (const table of ['sale_item_taxes', 'purchase_item_taxes']) {
      await queryRunner.query(`
        ALTER TABLE "${table}"
          ADD COLUMN "tax_classification" "tax_classification" NOT NULL DEFAULT 'GRAVADO';
      `);
      await queryRunner.query(
        `UPDATE "${table}" SET "tax_classification" = 'EXENTO' WHERE "tax_rate" = 0`,
      );
      await queryRunner.query(
        `ALTER TABLE "${table}" ALTER COLUMN "tax_classification" DROP DEFAULT`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['purchase_item_taxes', 'sale_item_taxes']) {
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP COLUMN IF EXISTS "tax_classification"`,
      );
    }
    await queryRunner.query(
      `ALTER TABLE "taxes" DROP COLUMN IF EXISTS "classification"`,
    );
    await queryRunner.query(`DROP TYPE IF EXISTS "tax_classification"`);
  }
}
