import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * El fondo de pantalla de la tienda.
 *
 * Es una lista cerrada y no un color libre, a diferencia de la marca y los
 * botones. Un fondo cualquiera arrastra a todo lo demás: los textos, los
 * bordes, las superficies de las tarjetas y las sombras se calculan contra él,
 * y un fondo a media luz deja la aplicación entera sin contraste. Cinco
 * opciones probadas cubren lo que se pide —blanco, gris, oscuro, negro— y
 * dejan seguir al dispositivo a quien ya lo tenía así.
 *
 * Ver docs/store-branding.md.
 */
export class StoreBackground1757000000000 implements MigrationInterface {
  name = 'StoreBackground1757000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "store_branding"
        ADD COLUMN "background" character varying(16) NOT NULL DEFAULT 'white'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "store_branding" DROP COLUMN "background"`,
    );
  }
}
