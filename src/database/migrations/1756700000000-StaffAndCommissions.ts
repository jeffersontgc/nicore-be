import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lo que hace falta para personal y comisiones.
 *
 * **Los estados eran `varchar` sin restricción.** Doce columnas de estado
 * —empleado, contrato, ausencia, asistencia, tipo de compensación— aceptaban
 * cualquier cadena. Con la aplicación validando en la entrada eso "funciona",
 * hasta que un importador o una consulta a mano mete `activo` en minúscula y la
 * pantalla deja de encontrar a esa persona sin que nada falle. Las restricciones
 * `CHECK` ponen el vocabulario en la base, que es donde no se puede olvidar.
 *
 * **`commission_settlements` es una tabla nueva.** Pagar comisiones es plata que
 * sale del negocio hacia una persona, y eso necesita un documento: qué se
 * incluyó, quién lo autorizó, con qué se pagó y qué asiento produjo. Deducir la
 * liquidación agrupando por `paid_at` se rompe en cuanto dos pagos caen en el
 * mismo segundo, y no deja dónde anotar la forma de pago ni la referencia.
 *
 * **`period_start` y `period_end` en `commission_entries`** son para el bono por
 * meta, que se devenga por período y no por venta. Sin ellos el motor no puede
 * saber si el bono de agosto ya está calculado, y lo duplicaría en cada barrido;
 * el índice único parcial es la garantía.
 */
export class StaffAndCommissions1756700000000 implements MigrationInterface {
  name = 'StaffAndCommissions1756700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ─── El vocabulario de personal ─────────────────────────────────────────

    const checks: Array<[string, string, string, string[]]> = [
      [
        'employees',
        'status',
        'employees_status_check',
        ['ACTIVE', 'ON_LEAVE', 'SUSPENDED', 'TERMINATED'],
      ],
      [
        'employee_contracts',
        'contract_type',
        'employee_contracts_type_check',
        ['PERMANENT', 'FIXED_TERM', 'TEMPORARY', 'PART_TIME', 'SERVICES'],
      ],
      [
        'employee_contracts',
        'status',
        'employee_contracts_status_check',
        ['ACTIVE', 'EXPIRED', 'TERMINATED'],
      ],
      [
        'employee_compensation',
        'compensation_type',
        'employee_compensation_type_check',
        ['BASE_SALARY', 'ALLOWANCE', 'BONUS', 'OVERTIME_RATE', 'OTHER'],
      ],
      [
        'employee_attendance',
        'status',
        'employee_attendance_status_check',
        ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED', 'HOLIDAY'],
      ],
      [
        'employee_leaves',
        'status',
        'employee_leaves_status_check',
        ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'],
      ],
      [
        'employee_documents',
        'document_type',
        'employee_documents_type_check',
        ['IDENTITY', 'CONTRACT', 'CERTIFICATE', 'MEDICAL', 'OTHER'],
      ],
    ];

    for (const [table, column, name, values] of checks) {
      const list = values.map((value) => `'${value}'`).join(', ');
      await queryRunner.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = '${name}'
          ) THEN
            ALTER TABLE "${table}"
              ADD CONSTRAINT "${name}"
              CHECK ("${column}" IS NULL OR "${column}" IN (${list}));
          END IF;
        END $$;
      `);
    }

    // ─── Los índices de las pantallas de personal ───────────────────────────

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_employees_directory"
         ON "employees" ("store_id", "status", "lastname")
       WHERE "deleted_at" IS NULL;`,
    );

    // El código de empleado se busca a mano y tiene que ser único por tienda.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_employees_code"
         ON "employees" ("store_id", "employee_code")
       WHERE "deleted_at" IS NULL AND "employee_code" IS NOT NULL;`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_attendance_employee_day"
         ON "employee_attendance" ("employee_id", "check_in" DESC);`,
    );

    // Un turno abierto por persona: fichar dos veces sin salir dejaría dos
    // turnos corriendo y las horas trabajadas saldrían al doble.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_attendance_open_shift"
         ON "employee_attendance" ("employee_id")
       WHERE "check_out" IS NULL;`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_leaves_employee_range"
         ON "employee_leaves" ("employee_id", "start_date" DESC);`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_leaves_pending"
         ON "employee_leaves" ("status", "start_date");`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_contracts_employee"
         ON "employee_contracts" ("employee_id", "start_date" DESC);`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_compensation_employee"
         ON "employee_compensation" ("employee_id", "effective_from" DESC);`,
    );

    // ─── Comisiones ─────────────────────────────────────────────────────────

    await queryRunner.query(
      `ALTER TABLE "commission_entries"
         ADD COLUMN IF NOT EXISTS "period_start" date NULL,
         ADD COLUMN IF NOT EXISTS "period_end" date NULL,
         ADD COLUMN IF NOT EXISTS "settlement_id" bigint NULL,
         ADD COLUMN IF NOT EXISTS "notes" text NULL;`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "commission_settlements" (
        "id"                bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        "uuid"              uuid NOT NULL UNIQUE,
        "store_id"          bigint NOT NULL,
        "employee_id"       bigint NOT NULL,
        "settlement_number" varchar(50) NOT NULL,
        "period_start"      date NOT NULL,
        "period_end"        date NOT NULL,
        "entry_count"       integer NOT NULL DEFAULT 0,
        "total_amount"      numeric(15,2) NOT NULL DEFAULT 0,
        "status"            varchar(20) NOT NULL DEFAULT 'DRAFT',
        "payment_method_id" bigint NULL,
        "reference"         varchar(255) NULL,
        "notes"             text NULL,
        "journal_entry_id"  bigint NULL,
        "paid_at"           timestamptz NULL,
        "created_by"        bigint NOT NULL,
        "paid_by"           bigint NULL,
        "created_at"        timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updated_at"        timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "commission_settlements_status_check"
          CHECK ("status" IN ('DRAFT', 'PAID', 'CANCELLED'))
      );
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
           WHERE conname = 'commission_settlements_store_fkey'
        ) THEN
          ALTER TABLE "commission_settlements"
            ADD CONSTRAINT "commission_settlements_store_fkey"
            FOREIGN KEY ("store_id") REFERENCES "stores"("id")
            ON UPDATE CASCADE ON DELETE CASCADE,
            ADD CONSTRAINT "commission_settlements_employee_fkey"
            FOREIGN KEY ("employee_id") REFERENCES "employees"("id")
            ON UPDATE CASCADE ON DELETE RESTRICT,
            ADD CONSTRAINT "commission_settlements_created_by_fkey"
            FOREIGN KEY ("created_by") REFERENCES "users"("id")
            ON UPDATE CASCADE ON DELETE RESTRICT;
        END IF;
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
           WHERE conname = 'commission_entries_settlement_fkey'
        ) THEN
          ALTER TABLE "commission_entries"
            ADD CONSTRAINT "commission_entries_settlement_fkey"
            FOREIGN KEY ("settlement_id")
            REFERENCES "commission_settlements"("id")
            ON UPDATE CASCADE ON DELETE SET NULL;
        END IF;
      END $$;
    `);

    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_settlements_number"
         ON "commission_settlements" ("store_id", "settlement_number");`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_settlements_employee"
         ON "commission_settlements" ("employee_id", "period_end" DESC);`,
    );

    // El bono por meta se devenga por período, no por venta. Sin esta
    // restricción, cada barrido volvería a crearlo.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_commission_period_bonus"
         ON "commission_entries"
            ("store_id", "employee_id", "commission_rule_id",
             "period_start", "period_end")
       WHERE "sale_id" IS NULL AND "commission_rule_id" IS NOT NULL;`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_commission_entries_board"
         ON "commission_entries" ("store_id", "status", "calculated_at" DESC);`,
    );

    // El motor busca lo ya devengado de una venta para calcular la diferencia.
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_commission_entries_accrued"
         ON "commission_entries"
            ("sale_id", "employee_id", "commission_rule_id");`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_commission_entries_settlement"
         ON "commission_entries" ("settlement_id");`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_employee_plans_validity"
         ON "employee_commission_plans"
            ("employee_id", "valid_from" DESC, "valid_to");`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_employee_plans_validity";`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_commission_entries_settlement";`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_commission_entries_accrued";`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_commission_entries_board";`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_commission_period_bonus";`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_settlements_employee";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_settlements_number";`);
    await queryRunner.query(
      `ALTER TABLE "commission_entries"
         DROP CONSTRAINT IF EXISTS "commission_entries_settlement_fkey";`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "commission_settlements";`);
    await queryRunner.query(
      `ALTER TABLE "commission_entries"
         DROP COLUMN IF EXISTS "period_start",
         DROP COLUMN IF EXISTS "period_end",
         DROP COLUMN IF EXISTS "settlement_id",
         DROP COLUMN IF EXISTS "notes";`,
    );

    for (const index of [
      'idx_compensation_employee',
      'idx_contracts_employee',
      'idx_leaves_pending',
      'idx_leaves_employee_range',
      'idx_attendance_open_shift',
      'idx_attendance_employee_day',
      'idx_employees_code',
      'idx_employees_directory',
    ]) {
      await queryRunner.query(`DROP INDEX IF EXISTS "${index}";`);
    }

    for (const name of [
      'employee_documents_type_check',
      'employee_leaves_status_check',
      'employee_attendance_status_check',
      'employee_compensation_type_check',
      'employee_contracts_status_check',
      'employee_contracts_type_check',
      'employees_status_check',
    ]) {
      const table = name.startsWith('employees')
        ? 'employees'
        : name.replace(/_(type|status)_check$/, '');
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "${name}";`,
      );
    }
  }
}
