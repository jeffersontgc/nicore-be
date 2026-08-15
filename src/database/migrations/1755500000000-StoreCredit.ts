import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lo que le faltaba al fiado. Ver docs/store-credit.md.
 *
 * El modelo ya traía casi todo —`allow_credit_sales` con su override por
 * sucursal, la cuenta de crédito con límite y saldo, y los movimientos con
 * saldo resultante—, así que aquí solo se añaden tres piezas:
 *
 *   store_branch_id  en qué sucursal se fió o se abonó. Es lo que permite que
 *                    una sucursal consulte lo que otra fió, y con ello que el
 *                    límite sea de la tienda y no se pueda multiplicar
 *                    fiando en cada local.
 *   due_date         cuándo se espera el pago. Sin esto hay deudores, pero no
 *                    morosos. Es opcional a propósito: en la pulpería el
 *                    plazo real es "cuando cobre la quincena".
 *   default_credit_limit  el límite que se propone al abrir una cuenta, para
 *                    no teclearlo en cada alta. El dueño lo ajusta por cliente.
 */
export class StoreCredit1755500000000 implements MigrationInterface {
  name = 'StoreCredit1755500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "customer_credit_transactions"
        ADD COLUMN "store_branch_id" bigint,
        ADD COLUMN "due_date" date;

      ALTER TABLE "customer_credit_transactions"
        ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id")
        ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

      CREATE INDEX ON "customer_credit_transactions" ("store_branch_id");
      -- Los morosos se buscan por vencimiento entre los que aún deben.
      CREATE INDEX ON "customer_credit_transactions" ("due_date");
    `);

    await queryRunner.query(`
      ALTER TABLE "store_settings"
        ADD COLUMN "default_credit_limit" numeric(15,2) NOT NULL DEFAULT 0;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "store_settings" DROP COLUMN IF EXISTS "default_credit_limit";
      ALTER TABLE "customer_credit_transactions"
        DROP COLUMN IF EXISTS "store_branch_id",
        DROP COLUMN IF EXISTS "due_date";
    `);
  }
}
