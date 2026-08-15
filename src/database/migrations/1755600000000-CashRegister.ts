import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lo que le faltaba a la caja. Ver docs/cash-register.md.
 *
 * El grueso ya existía —sesiones con fondo, esperado, contado y diferencia, y
 * movimientos con enlace a pagos de venta y de devolución—, así que aquí se
 * cierra el hueco del fiado y se ponen las salvaguardas del arqueo.
 */
export class CashRegister1755600000000 implements MigrationInterface {
  name = 'CashRegister1755600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Un abono a un fiado entra a la caja pero no es una venta ni una
    // devolución. Sin un tipo propio habría que registrarlo como DEPOSIT, que
    // significa traer cambio, y el corte del día mezclaría cobranza con
    // reposición de billetes.
    await queryRunner.query(`
      ALTER TYPE "cash_movement_type" ADD VALUE IF NOT EXISTS 'CREDIT_PAYMENT';
    `);

    // Sin esto el dinero entra a la caja sin saberse de qué deuda venía.
    await queryRunner.query(`
      ALTER TABLE "cash_movements" ADD COLUMN "credit_transaction_id" bigint;

      ALTER TABLE "cash_movements" ADD FOREIGN KEY ("credit_transaction_id")
        REFERENCES "customer_credit_transactions" ("id")
        ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

      CREATE INDEX ON "cash_movements" ("credit_transaction_id");
    `);

    // Dos sesiones abiertas a la vez en la misma caja hacen que ningún arqueo
    // cuadre: los movimientos se reparten entre ambas sin criterio.
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_cash_session_abierta_por_caja"
        ON "cash_register_sessions" ("cash_register_id")
        WHERE "status" = 'OPEN';
    `);

    // Si cada cajero abre la suya, el faltante tiene dueño. Por defecto sí,
    // para que quien tiene varios cajeros arranque protegido; el dueño puede
    // apagarlo, y una sucursal puede llevar la contraria a su tienda.
    await queryRunner.query(`
      ALTER TABLE "store_settings"
        ADD COLUMN "cash_session_per_user" boolean NOT NULL DEFAULT true;

      ALTER TABLE "branch_settings"
        ADD COLUMN "cash_session_per_user" boolean;
    `);

    // La tabla no tenía timestamps.
    await queryRunner.query(`
      ALTER TABLE "cash_registers"
        ADD COLUMN "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
        ADD COLUMN "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "cash_registers"
        DROP COLUMN IF EXISTS "created_at",
        DROP COLUMN IF EXISTS "updated_at";

      ALTER TABLE "branch_settings" DROP COLUMN IF EXISTS "cash_session_per_user";
      ALTER TABLE "store_settings" DROP COLUMN IF EXISTS "cash_session_per_user";

      DROP INDEX IF EXISTS "uq_cash_session_abierta_por_caja";

      ALTER TABLE "cash_movements" DROP COLUMN IF EXISTS "credit_transaction_id";
    `);
    // El valor CREDIT_PAYMENT del enum no se revierte: Postgres no permite
    // quitar valores de un tipo enum sin recrearlo, y dejarlo es inocuo.
  }
}
