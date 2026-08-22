import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Los colores y la tipografía de la tienda.
 *
 * Tabla propia y no columnas en `store_settings` por dos razones. La primera es
 * de responsabilidad: aquello son decisiones de **operación** —si se fía, con
 * qué límite, si se comisiona— y esto es apariencia; mezclarlas obliga a leer
 * veinte campos de negocio para pintar un botón. La segunda es práctica: la
 * apariencia la lee **cada pantalla en cada carga**, incluido el mostrador, y
 * conviene que esa consulta toque una fila pequeña y suya.
 *
 * Los colores se guardan como texto `#rrggbb`. No hay tipo de color en Postgres
 * y un entero obligaría a traducir en las dos puntas; el formato lo comprueba
 * la API con `class-validator`, que además puede decir *por qué* está mal.
 *
 * **No se guarda el color del texto sobre cada fondo.** Se calcula a partir de
 * la luminancia del color elegido: si se dejara configurar, alguien pondría
 * texto blanco sobre amarillo y el resultado sería una tienda ilegible que
 * nadie sabría arreglar. Ver docs/store-branding.md.
 */
export class StoreBranding1756900000000 implements MigrationInterface {
  name = 'StoreBranding1756900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "store_branding" (
        "id"            bigserial     PRIMARY KEY,
        "uuid"          uuid          NOT NULL UNIQUE,
        "store_id"      bigint        NOT NULL UNIQUE,
        "primary_color" varchar(7)    NOT NULL DEFAULT '#4a3aff',
        "button_color"  varchar(7)    NOT NULL DEFAULT '#4a3aff',
        "font_family"   varchar(40)   NOT NULL DEFAULT 'geist',
        "created_at"    timestamptz   NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updated_at"    timestamptz   NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "fk_store_branding_store"
          FOREIGN KEY ("store_id") REFERENCES "stores" ("id")
          ON DELETE CASCADE ON UPDATE CASCADE
      );
    `);

    // Los valores por defecto son los de la marca Nicore, así que una tienda
    // que nunca entre a personalizar se ve exactamente igual que hoy.
    await queryRunner.query(`
      INSERT INTO "store_branding" ("uuid", "store_id")
      SELECT gen_random_uuid(), s."id" FROM "stores" s
       WHERE s."deleted_at" IS NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "store_branding";`);
  }
}
