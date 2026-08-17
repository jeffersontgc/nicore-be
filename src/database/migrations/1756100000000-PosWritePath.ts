import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lo que le faltaba al modelo para que el punto de venta pueda escribir.
 *
 * Son dos columnas. Todo lo demás del punto de venta ya estaba: pausar una
 * venta es `sale_status.DRAFT`, el descuento vive en `sale_discounts`, el turno
 * en `cash_register_sessions` y el fiado en `customer_credit_transactions`.
 *
 * ## `sales.notes`
 *
 * `cancellation_reason` es otra cosa: explica por qué se anuló. Lo que faltaba
 * es la nota que el cajero escribe **mientras** vende —"pasa a retirar el
 * jueves", "pidió factura"— que sale en el ticket y queda en el historial.
 *
 * ## `sales.cash_session_id`
 *
 * Sin este enlace, el cierre de caja no puede enseñar el desglose por método de
 * pago, que es justo lo que docs/cash-register.md pide: *"el cierre muestra el
 * desglose por método aunque solo cuente el efectivo"*.
 *
 * El efectivo sí se podía reconstruir —cada pago en efectivo deja su
 * `cash_movements.sale_payment_id`— pero la tarjeta y la transferencia no
 * generan movimiento de caja, porque no tocan la gaveta. Sin la columna había
 * que adivinarlas por rango de horas, y con dos cajas abiertas en la misma
 * sucursal esa cuenta se mezcla.
 *
 * Es nullable: las ventas anteriores a esta migración no tienen turno, y una
 * venta importada o registrada por API tampoco tiene por qué tenerlo.
 */
export class PosWritePath1756100000000 implements MigrationInterface {
  name = 'PosWritePath1756100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "sales" ADD COLUMN "notes" text;`);

    await queryRunner.query(`
      ALTER TABLE "sales" ADD COLUMN "cash_session_id" bigint;
    `);
    await queryRunner.query(`
      ALTER TABLE "sales"
        ADD CONSTRAINT "fk_sales_cash_session"
        FOREIGN KEY ("cash_session_id") REFERENCES "cash_register_sessions" ("id")
        ON DELETE SET NULL;
    `);

    // El cierre pide todas las ventas de un turno, y es la única consulta que
    // recorre esta columna.
    await queryRunner.query(`
      CREATE INDEX "idx_sales_cash_session" ON "sales" ("cash_session_id");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_sales_cash_session";`);
    await queryRunner.query(`
      ALTER TABLE "sales" DROP CONSTRAINT IF EXISTS "fk_sales_cash_session";
    `);
    await queryRunner.query(`
      ALTER TABLE "sales" DROP COLUMN IF EXISTS "cash_session_id";
    `);
    await queryRunner.query(
      `ALTER TABLE "sales" DROP COLUMN IF EXISTS "notes";`,
    );
  }
}
