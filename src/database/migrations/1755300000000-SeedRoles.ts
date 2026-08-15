import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Los tres roles del sistema.
 *
 * Se siembran aquí y no se crean sobre la marcha: un rol que aparece la
 * primera vez que alguien se registra es un rol que nadie revisó, y del que
 * más adelante colgarán permisos.
 *
 *   SYSTEM · plataforma — el superadministrador de Nicore.
 *   OWNER  · tienda     — dueño del negocio, acceso completo a lo suyo.
 *   SELLER · tienda     — vendedor: opera el punto de venta.
 *
 * `is_system` en true impide que se modifiquen o borren desde la aplicación.
 */
export class SeedRoles1755300000000 implements MigrationInterface {
  name = 'SeedRoles1755300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO "roles" ("uuid", "code", "name", "description", "scope", "is_system") VALUES
        (gen_random_uuid(), 'SYSTEM', 'Superadministrador',
         'Personal de la plataforma: administra tiendas, planes y cobranza', 'SYSTEM', true),
        (gen_random_uuid(), 'OWNER', 'Propietario',
         'Dueño del negocio, con acceso completo a sus tiendas', 'STORE', true),
        (gen_random_uuid(), 'SELLER', 'Vendedor',
         'Opera el punto de venta y atiende a los clientes', 'STORE', true)
      ON CONFLICT DO NOTHING;
    `);

    // El rol OWNER se creaba sobre la marcha al registrarse el primer usuario,
    // con nombre 'Propietario' y sin descripción. Se unifica con el sembrado.
    await queryRunner.query(`
      UPDATE "roles"
         SET "description" = 'Dueño del negocio, con acceso completo a sus tiendas',
             "is_system" = true
       WHERE "code" = 'OWNER' AND "scope" = 'STORE';
    `);

    // Restos de la fase de pruebas.
    await queryRunner.query(`
      DELETE FROM "roles" WHERE "code" = 'PLATFORM_ADMIN';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM "roles" WHERE "code" IN ('SYSTEM', 'OWNER', 'SELLER');
    `);
  }
}
