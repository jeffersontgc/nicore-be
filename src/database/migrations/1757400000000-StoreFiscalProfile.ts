import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Perfil fiscal de la tienda ante la DGI (docs/taxes.md, docs/dgi-nicaragua.md).
 *
 * Seis columnas en `stores`. Sin cambio de comportamiento: `tax_enabled` sigue
 * siendo lo único que lee el checkout.
 *
 * - `fiscal_regime`: `GENERAL` solo donde `tax_enabled = true` (únicamente el
 *   régimen general traslada IVA); el resto queda `NULL` = sin declarar. No se
 *   adivina `CUOTA_FIJA`: una tienda sin IVA puede ser general con exentos.
 * - `taxpayer_person_type`: se infiere del RUC si cumple el patrón.
 * - `taxpayer_size` arranca en `RESTO` y `is_withholding_agent` en `false`.
 *
 * También normaliza `tax_id` (mayúsculas, sin guiones ni espacios) en stores,
 * customers y suppliers, pero SOLO donde el resultado cumple el formato de 14
 * caracteres; los demás quedan intactos.
 *
 * **La normalización no se revierte en `down`**: es idempotente e inocua.
 */
export class StoreFiscalProfile1757400000000 implements MigrationInterface {
  name = 'StoreFiscalProfile1757400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "fiscal_regime" AS ENUM ('GENERAL', 'CUOTA_FIJA')`,
    );
    await queryRunner.query(
      `CREATE TYPE "taxpayer_person_type" AS ENUM ('NATURAL', 'JURIDICA')`,
    );
    await queryRunner.query(
      `CREATE TYPE "taxpayer_size" AS ENUM ('GRANDE', 'PRINCIPAL', 'RESTO')`,
    );

    await queryRunner.query(`
      ALTER TABLE "stores"
        ADD COLUMN "fiscal_regime" "fiscal_regime" NULL,
        ADD COLUMN "taxpayer_person_type" "taxpayer_person_type" NULL,
        ADD COLUMN "taxpayer_size" "taxpayer_size" NOT NULL DEFAULT 'RESTO',
        ADD COLUMN "is_withholding_agent" boolean NOT NULL DEFAULT false,
        ADD COLUMN "municipality" varchar(100) NULL,
        ADD COLUMN "operations_started_on" date NULL;
    `);

    for (const table of ['stores', 'customers', 'suppliers']) {
      await queryRunner.query(`
        UPDATE "${table}"
           SET "tax_id" = upper(regexp_replace("tax_id", '[[:space:]-]', '', 'g'))
         WHERE "tax_id" IS NOT NULL
           AND upper(regexp_replace("tax_id", '[[:space:]-]', '', 'g'))
               ~ '^([A-Z][0-9]{13}|[0-9]{13}[A-Z])$'
           AND "tax_id" <> upper(regexp_replace("tax_id", '[[:space:]-]', '', 'g'));
      `);
    }

    await queryRunner.query(`
      UPDATE "stores" s
         SET "fiscal_regime" = 'GENERAL'
        FROM "store_settings" cfg
       WHERE cfg.store_id = s.id AND cfg.tax_enabled = true;
    `);

    await queryRunner.query(`
      UPDATE "stores"
         SET "taxpayer_person_type" = CASE
               WHEN "tax_id" ~ '^[A-Z][0-9]{13}$' THEN 'JURIDICA'::taxpayer_person_type
               ELSE 'NATURAL'::taxpayer_person_type
             END
       WHERE "tax_id" ~ '^([A-Z][0-9]{13}|[0-9]{13}[A-Z])$';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "stores"
        DROP COLUMN IF EXISTS "operations_started_on",
        DROP COLUMN IF EXISTS "municipality",
        DROP COLUMN IF EXISTS "is_withholding_agent",
        DROP COLUMN IF EXISTS "taxpayer_size",
        DROP COLUMN IF EXISTS "taxpayer_person_type",
        DROP COLUMN IF EXISTS "fiscal_regime";
    `);
    await queryRunner.query(`DROP TYPE IF EXISTS "taxpayer_size"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "taxpayer_person_type"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "fiscal_regime"`);
  }
}
