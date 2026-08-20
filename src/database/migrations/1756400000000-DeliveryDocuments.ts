import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Numeración y consultas de las entregas.
 *
 * `DELIVERY` entra en `document_type` con serie propia. No es un documento
 * fiscal —la factura la emitió la venta— pero sí hace falta numerarlo: la
 * entrega se nombra por teléfono, y "el pedido de la señora de la esquina" no
 * es un identificador.
 *
 * Los tres índices son los tres modos en que se abre la pizarra de reparto:
 * lo de hoy por sucursal, lo de cada repartidor y lo de cada cliente. Sin
 * ellos, cada apertura recorre la tabla entera.
 */
export class DeliveryDocuments1756400000000 implements MigrationInterface {
  name = 'DeliveryDocuments1756400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'DELIVERY';`,
    );

    // La pizarra abre por "lo que hay que despachar": estado y sucursal, con
    // la fecha programada como orden. Es un índice de tres columnas porque las
    // tres entran siempre juntas en esa consulta.
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_deliveries_board"
         ON "deliveries" ("store_id", "status", "scheduled_at");`,
    );

    // "Qué llevo yo hoy" es la consulta del repartidor, y la que mide su
    // rendimiento al cierre del día.
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_deliveries_courier"
         ON "deliveries" ("delivered_by", "delivered_at" DESC);`,
    );

    // El historial se lee siempre completo y en orden para pintar la línea de
    // tiempo de una entrega.
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_delivery_history_delivery"
         ON "delivery_status_history" ("delivery_id", "created_at");`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_delivery_history_delivery";`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_deliveries_courier";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_deliveries_board";`);
    // El valor del enum no se quita: Postgres no lo permite sin recrear el
    // tipo, y hacerlo con filas que lo usan las dejaría huérfanas.
  }
}
