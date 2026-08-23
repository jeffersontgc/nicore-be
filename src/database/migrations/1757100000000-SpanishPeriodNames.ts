import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Los períodos contables, en español.
 *
 * Se llamaban «August 2026» porque el nombre salía de
 * `to_char(fecha, 'TMMonth YYYY')`, y el prefijo `TM` traduce según el
 * `lc_time` del **servidor de base de datos** —`en_US` en la imagen oficial de
 * Postgres—. Además de estar en el idioma equivocado, el nombre dependía de
 * dónde corriera la base: el mismo código daba «August» aquí y «agosto» en un
 * servidor con otro locale.
 *
 * Esta migración renombra los que ya existen. Los nuevos los arma
 * `AccountingSetupService` con la lista de meses escrita en el código.
 */
export class SpanishPeriodNames1757100000000 implements MigrationInterface {
  name = 'SpanishPeriodNames1757100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "accounting_periods"
         SET "name" = (ARRAY['Enero','Febrero','Marzo','Abril','Mayo','Junio',
                             'Julio','Agosto','Septiembre','Octubre',
                             'Noviembre','Diciembre'])
                        [extract(month from "start_date")::int]
                      || ' ' || to_char("start_date", 'YYYY')
       WHERE "name" ~ '^[A-Z][a-z]+ [0-9]{4}$'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "accounting_periods"
         SET "name" = to_char("start_date", 'TMMonth YYYY')
    `);
  }
}
