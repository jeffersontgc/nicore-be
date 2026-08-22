import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * La plantilla del punto de venta que eligió la tienda.
 *
 * El mostrador de una ferretería y el de una pulpería no se parecen: uno busca
 * entre trescientas referencias con un lector en la mano, el otro cobra veinte
 * productos de memoria. Una sola disposición sirve a los dos a medias, y la
 * diferencia se paga en segundos por venta, todo el día.
 *
 * Es una **preferencia de presentación**, no de operación: no cambia qué se
 * puede hacer ni cómo se calcula nada, solo dónde está cada cosa en la
 * pantalla. Por eso vive en `store_settings` junto a las demás preferencias y
 * no en una tabla propia.
 *
 * Se guarda como texto y no como enum de Postgres a propósito: añadir una
 * plantilla nueva es entonces un despliegue del frontend, no una migración con
 * `ALTER TYPE`. La validación de que el valor es uno de los conocidos la hace
 * la API con `class-validator`, y el frontend cae a la de siempre ante un
 * valor que no reconoce.
 */
export class PosTemplate1756800000000 implements MigrationInterface {
  name = 'PosTemplate1756800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "store_settings"
        ADD COLUMN "selected_template" varchar(40) NOT NULL
        DEFAULT 'default_template';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "store_settings" DROP COLUMN IF EXISTS "selected_template";
    `);
  }
}
