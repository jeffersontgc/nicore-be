import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Interruptor de impuestos por tienda. Ver docs/taxes.md.
 *
 * La mayoría de las pulperías están en cuota fija: pagan una cuota mensual y no
 * trasladan IVA. Para esas tiendas el impuesto no debe existir en la interfaz
 * —ni una línea de "IVA: C$0.00" en el ticket, que parece que el sistema falló—
 * y hoy eso solo se lograba no configurando impuestos, que es ausencia de dato,
 * no una decisión.
 *
 * Arranca en `false` a propósito. El giro más común del producto no cobra
 * impuesto, así que encenderlo tiene que ser un acto deliberado del dueño;
 * al revés, una tienda de cuota fija empezaría cobrando de más.
 *
 * **No hay override por sucursal.** `allow_credit_sales` y
 * `cash_session_per_user` sí lo tienen porque son preferencias de operación,
 * y una sucursal grande puede querer algo distinto. El régimen fiscal no: es
 * de la persona jurídica, y dos sucursales de la misma tienda no pueden estar
 * en regímenes distintos. Dejarlo configurable por sucursal solo permitiría
 * construir un estado imposible.
 */
export class StoreTaxEnabled1755800000000 implements MigrationInterface {
  name = 'StoreTaxEnabled1755800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "store_settings"
        ADD COLUMN "tax_enabled" boolean NOT NULL DEFAULT false;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "store_settings" DROP COLUMN IF EXISTS "tax_enabled";
    `);
  }
}
