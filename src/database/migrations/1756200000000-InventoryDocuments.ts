import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Numeración de los documentos internos de inventario.
 *
 * `document_sequences` ya resuelve el problema difícil —reservar el siguiente
 * número sin que dos terminales saquen el mismo— y lo hace en una sola
 * sentencia. Lo único que le faltaba a los ajustes y traslados era existir en
 * el enum `document_type`.
 *
 * Se añaden ahí y no en una tabla nueva porque son eso: tipos de documento. Que
 * los otros cinco valores sean fiscales y estos dos internos no cambia lo que
 * la secuencia hace con ellos, y una segunda tabla de numeración sería el mismo
 * código dos veces, con la misma condición de carrera que resolver otra vez.
 *
 * `ADD VALUE` no se puede **usar** en la misma transacción que lo crea; añadirlo
 * sí, que es todo lo que hace esta migración.
 */
export class InventoryDocuments1756200000000 implements MigrationInterface {
  name = 'InventoryDocuments1756200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'ADJUSTMENT';`,
    );
    await queryRunner.query(
      `ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'TRANSFER';`,
    );

    // El libro de inventario se lee casi siempre por sucursal y en orden
    // cronológico inverso. Sin este índice, cada apertura de la pantalla de
    // movimientos recorre la tabla entera, que es la que más crece del sistema.
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_inventory_movements_branch_date"
         ON "inventory_movements" ("store_branch_id", "created_at" DESC);`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_inventory_movements_variant_date"
         ON "inventory_movements" ("product_variant_id", "created_at" DESC);`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_inventory_movements_variant_date";`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_inventory_movements_branch_date";`,
    );
    // Los valores del enum no se quitan: Postgres no lo permite sin recrear el
    // tipo, y hacerlo con filas que los usan las dejaría huérfanas.
  }
}
