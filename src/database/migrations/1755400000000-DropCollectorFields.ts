import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Elimina el rastro de vendedor y cobrador por persona.
 *
 * El modelo preveía un equipo comercial —quién vendió la tienda, quién la
 * cobra, quién trajo cada pago—, pero la operación real es de una sola
 * persona: el superadministrador vende, cobra y registra. Tres columnas que
 * siempre tendrían el mismo valor no aportan nada y obligan a mantener la
 * ficción de que existen varios responsables.
 *
 * Si algún día hay equipo, vuelven — pero apuntando a una tabla de personal
 * de la plataforma, no a `users`: un vendedor de calle no necesita cuenta en
 * el sistema que le vende a las tiendas.
 */
export class DropCollectorFields1755400000000 implements MigrationInterface {
  name = 'DropCollectorFields1755400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "store_subscriptions" DROP COLUMN IF EXISTS "sold_by";
      ALTER TABLE "store_subscriptions" DROP COLUMN IF EXISTS "collector_id";
      ALTER TABLE "platform_payments" DROP COLUMN IF EXISTS "collected_by";
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "store_subscriptions" ADD COLUMN "sold_by" bigint;
      ALTER TABLE "store_subscriptions" ADD COLUMN "collector_id" bigint;
      ALTER TABLE "platform_payments" ADD COLUMN "collected_by" bigint;

      ALTER TABLE "store_subscriptions" ADD FOREIGN KEY ("sold_by")
        REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
      ALTER TABLE "store_subscriptions" ADD FOREIGN KEY ("collector_id")
        REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    `);
    // collected_by era NOT NULL: al revertir queda nullable, porque no hay
    // forma de reconstruir quién cobró cada pago.
  }
}
