import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './src/app.module';

const main = async (): Promise<void> => {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const ds = app.get(DataSource);
  const q = async (label: string, sql: string) => {
    console.log(label, await ds.query(sql));
  };
  await q('categorias:', `SELECT id, store_id, name, code FROM categories WHERE store_id = 13 ORDER BY id LIMIT 12`);
  await q('unidades:', `SELECT id, store_id, code, name, abbreviation FROM units WHERE store_id = 13 ORDER BY id LIMIT 12`);
  await q('marcas:', `SELECT id, name FROM brands WHERE store_id = 13 LIMIT 5`);
  await q('impuestos:', `SELECT id, code, name, rate, is_inclusive, is_active FROM taxes WHERE store_id = 13`);
  await q('settings:', `SELECT tax_enabled, allow_negative_stock, allow_credit_sales FROM store_settings WHERE store_id = 13`);
  await q('variant tax cols:', `SELECT column_name, is_nullable FROM information_schema.columns WHERE table_name = 'product_variant_taxes'`);
  await q('inventory_balances cols:', `SELECT column_name FROM information_schema.columns WHERE table_name = 'inventory_balances'`);
  await app.close();
};
void main();
