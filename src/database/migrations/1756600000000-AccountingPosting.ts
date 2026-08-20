import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lo que hace falta para contabilizar la operación.
 *
 * **El índice único sobre `(store_id, source_type, source_id)` es la pieza
 * central.** El motor de asientos barre las ventas, compras, gastos y
 * movimientos de caja que todavía no están contabilizados y les crea su
 * asiento; si ese barrido se lanza dos veces —dos pestañas abiertas, un clic
 * repetido, un reintento— sin una restricción en la base cada operación
 * quedaría contabilizada dos veces y el balance saldría al doble. No basta con
 * comprobarlo en el servicio: entre el `SELECT` y el `INSERT` cabe otra
 * petición. Es parcial porque los asientos manuales no tienen origen y pueden
 * repetirse cuantos haga falta.
 *
 * **`cash_movements.expense_payment_id`** cierra un agujero que no era visible
 * hasta que hubo que contabilizar: pagar un gasto en efectivo escribe un
 * retiro de la gaveta, y ese retiro era indistinguible de uno que alguien
 * hizo a mano. El motor lo habría contabilizado dos veces —una por el pago del
 * gasto y otra por el retiro— y el gasto saldría al doble. La columna es la
 * misma solución que ya tenían `sale_payment_id` y `credit_transaction_id`.
 */
export class AccountingPosting1756600000000 implements MigrationInterface {
  name = 'AccountingPosting1756600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "cash_movements"
         ADD COLUMN IF NOT EXISTS "expense_payment_id" bigint NULL;`,
    );

    // La restricción se añade aparte y con nombre propio: sin `IF NOT EXISTS`
    // en `ADD CONSTRAINT`, hay que preguntar antes.
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
           WHERE conname = 'cash_movements_expense_payment_id_fkey'
        ) THEN
          ALTER TABLE "cash_movements"
            ADD CONSTRAINT "cash_movements_expense_payment_id_fkey"
            FOREIGN KEY ("expense_payment_id") REFERENCES "expense_payments"("id")
            ON UPDATE CASCADE ON DELETE SET NULL;
        END IF;
      END $$;
    `);

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_cash_movements_expense_payment"
         ON "cash_movements" ("expense_payment_id");`,
    );

    // La red de seguridad contra contabilizar dos veces la misma operación.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_journal_entries_source"
         ON "journal_entries" ("store_id", "source_type", "source_id")
       WHERE "source_id" IS NOT NULL;`,
    );

    // El libro diario se lee por fecha, siempre.
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_journal_entries_date"
         ON "journal_entries" ("store_id", "entry_date" DESC, "id" DESC);`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_journal_entries_period"
         ON "journal_entries" ("accounting_period_id", "status");`,
    );

    // El mayor y el balance recorren las líneas por cuenta.
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_journal_entry_lines_account"
         ON "journal_entry_lines" ("account_id", "journal_entry_id");`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_accounts_store_type"
         ON "accounts" ("store_id", "account_type", "code");`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_bank_transactions_account_date"
         ON "bank_transactions" ("financial_account_id", "transaction_date" DESC);`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_bank_transactions_pending"
         ON "bank_transactions" ("financial_account_id", "reconciled");`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_bank_transactions_pending";`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_bank_transactions_account_date";`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_accounts_store_type";`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_journal_entry_lines_account";`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_journal_entries_period";`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_journal_entries_date";`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_journal_entries_source";`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_cash_movements_expense_payment";`,
    );
    await queryRunner.query(
      `ALTER TABLE "cash_movements"
         DROP CONSTRAINT IF EXISTS "cash_movements_expense_payment_id_fkey";`,
    );
    await queryRunner.query(
      `ALTER TABLE "cash_movements" DROP COLUMN IF EXISTS "expense_payment_id";`,
    );
  }
}
