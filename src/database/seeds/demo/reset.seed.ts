import { DataSource } from 'typeorm';

import { DEMO } from './data';
import { log } from './context';

/**
 * Borra la tienda de demostración y todo lo que cuelga de ella.
 *
 * **El orden va de hijo a madre y no es negociable.** Con las claves ajenas de
 * por medio, borrar la tienda primero falla a mitad de camino y deja un
 * escenario roto —peor que uno sucio, porque el siguiente `seed:demo` se
 * encuentra medio catálogo y ninguna venta—. Cada bloque de abajo existe porque
 * algo lo referencia.
 *
 * **La lista salió del esquema, no de la memoria.** La primera versión se
 * escribió a ojo y falló seis veces seguidas: `accounting_accounts` se llama
 * `accounts`, `expense_lines` se llama `expense_items`, `product_barcodes` no
 * lleva el `variant` en el nombre, y faltaban `sale_items`, los historiales de
 * precio y costo, y las promociones. Adivinar nombres de tabla no es una
 * técnica.
 *
 * Se borra por `store_id` y por el correo del dueño, nunca por nombre: dos
 * tiendas pueden llamarse igual, y el correo es único en la plataforma.
 */

/**
 * Las sentencias, en orden.
 *
 * `$1` es siempre el id de la tienda. Va como lista y no como un `.sql` para que
 * el orden viva junto al código que lo necesita y no en otro archivo que hay que
 * acordarse de mantener.
 */
const STATEMENTS: string[] = [
  // ─── Primero, soltar los punteros al libro contable ───────────────────────
  //
  // Las ventas, las compras y los gastos **apuntan a su asiento**, así que borrar
  // los asientos antes que ellos falla por clave ajena. Se sueltan los punteros
  // y el libro se borra más abajo.
  `UPDATE sales SET accounting_journal_entry_id = NULL WHERE store_id = $1`,
  `UPDATE purchases SET accounting_journal_entry_id = NULL WHERE store_id = $1`,
  `UPDATE expenses SET accounting_journal_entry_id = NULL WHERE store_id = $1`,
  // Un asiento revertido apunta al original: es una referencia a su propia tabla.
  `UPDATE journal_entries SET reversed_entry_id = NULL WHERE store_id = $1`,

  // ─── Contabilidad: los movimientos ────────────────────────────────────────
  `DELETE FROM bank_reconciliations WHERE financial_account_id IN (
     SELECT id FROM financial_accounts WHERE store_id = $1)`,
  `DELETE FROM bank_transactions WHERE financial_account_id IN (
     SELECT id FROM financial_accounts WHERE store_id = $1)`,
  `DELETE FROM journal_entry_lines WHERE journal_entry_id IN (
     SELECT id FROM journal_entries WHERE store_id = $1)`,
  `DELETE FROM journal_entries WHERE store_id = $1`,

  // ─── Comisiones ───────────────────────────────────────────────────────────
  `DELETE FROM commission_entries WHERE store_id = $1`,
  `DELETE FROM commission_settlements WHERE store_id = $1`,
  `DELETE FROM commission_rules WHERE commission_plan_id IN (
     SELECT id FROM commission_plans WHERE store_id = $1)`,
  `DELETE FROM employee_commission_plans WHERE commission_plan_id IN (
     SELECT id FROM commission_plans WHERE store_id = $1)`,
  `DELETE FROM commission_plans WHERE store_id = $1`,

  // ─── Gastos ───────────────────────────────────────────────────────────────
  `DELETE FROM expense_payments WHERE expense_id IN (
     SELECT id FROM expenses WHERE store_id = $1)`,
  `DELETE FROM expense_items WHERE expense_id IN (
     SELECT id FROM expenses WHERE store_id = $1)`,
  `DELETE FROM expenses WHERE store_id = $1`,
  `DELETE FROM expense_categories WHERE store_id = $1`,

  // ─── Entregas ─────────────────────────────────────────────────────────────
  `DELETE FROM delivery_status_history WHERE delivery_id IN (
     SELECT id FROM deliveries WHERE store_id = $1)`,
  `DELETE FROM delivery_addresses WHERE delivery_id IN (
     SELECT id FROM deliveries WHERE store_id = $1)`,
  `DELETE FROM delivery_items WHERE delivery_id IN (
     SELECT id FROM deliveries WHERE store_id = $1)`,
  `DELETE FROM deliveries WHERE store_id = $1`,

  // ─── Caja ─────────────────────────────────────────────────────────────────
  `DELETE FROM cash_movements WHERE cash_session_id IN (
     SELECT s.id FROM cash_register_sessions s
       JOIN cash_registers r ON r.id = s.cash_register_id
      WHERE r.store_id = $1)`,
  `DELETE FROM cash_register_sessions WHERE cash_register_id IN (
     SELECT id FROM cash_registers WHERE store_id = $1)`,
  `DELETE FROM cash_registers WHERE store_id = $1`,

  // ─── Fiado ────────────────────────────────────────────────────────────────
  `DELETE FROM customer_credit_transactions WHERE credit_account_id IN (
     SELECT id FROM customer_credit_accounts WHERE store_id = $1)`,
  `DELETE FROM customer_credit_accounts WHERE store_id = $1`,

  // ─── Ventas ───────────────────────────────────────────────────────────────
  `DELETE FROM sale_return_payments WHERE return_id IN (
     SELECT id FROM sale_returns WHERE store_id = $1)`,
  `DELETE FROM sale_return_items WHERE return_id IN (
     SELECT id FROM sale_returns WHERE store_id = $1)`,
  `DELETE FROM sale_returns WHERE store_id = $1`,
  `DELETE FROM sale_payments WHERE sale_id IN (
     SELECT id FROM sales WHERE store_id = $1)`,
  `DELETE FROM sale_sellers WHERE sale_id IN (
     SELECT id FROM sales WHERE store_id = $1)`,
  `DELETE FROM sales_order_items WHERE order_id IN (
     SELECT id FROM sales_orders WHERE store_id = $1)`,
  `DELETE FROM sales_orders WHERE store_id = $1`,
  `DELETE FROM sales_quote_items WHERE quote_id IN (
     SELECT id FROM sales_quotes WHERE store_id = $1)`,
  `DELETE FROM sales_quotes WHERE store_id = $1`,

  // ─── Compras ──────────────────────────────────────────────────────────────
  `DELETE FROM purchase_return_items WHERE purchase_return_id IN (
     SELECT id FROM purchase_returns WHERE store_id = $1)`,
  `DELETE FROM purchase_returns WHERE store_id = $1`,
  `DELETE FROM purchase_payments WHERE purchase_id IN (
     SELECT id FROM purchases WHERE store_id = $1)`,
  `DELETE FROM purchase_items WHERE purchase_id IN (
     SELECT id FROM purchases WHERE store_id = $1)`,
  `DELETE FROM purchases WHERE store_id = $1`,
  `DELETE FROM purchase_receipt_items WHERE purchase_receipt_id IN (
     SELECT id FROM purchase_receipts WHERE store_id = $1)`,
  `DELETE FROM purchase_receipts WHERE store_id = $1`,
  `DELETE FROM purchase_order_items WHERE purchase_order_id IN (
     SELECT id FROM purchase_orders WHERE store_id = $1)`,
  `DELETE FROM purchase_orders WHERE store_id = $1`,

  // ─── Inventario ───────────────────────────────────────────────────────────
  `DELETE FROM inventory_movements WHERE store_id = $1`,
  `DELETE FROM inventory_reservations WHERE store_id = $1`,
  `DELETE FROM inventory_count_items WHERE count_id IN (
     SELECT id FROM inventory_counts WHERE store_id = $1)`,
  `DELETE FROM inventory_counts WHERE store_id = $1`,
  `DELETE FROM inventory_adjustment_items WHERE adjustment_id IN (
     SELECT id FROM inventory_adjustments WHERE store_id = $1)`,
  `DELETE FROM inventory_adjustments WHERE store_id = $1`,
  `DELETE FROM stock_transfer_items WHERE transfer_id IN (
     SELECT id FROM stock_transfers WHERE store_id = $1)`,
  `DELETE FROM stock_transfers WHERE store_id = $1`,
  `DELETE FROM inventory_serials WHERE store_id = $1`,
  `DELETE FROM inventory_lots WHERE store_id = $1`,
  `DELETE FROM inventory_balances WHERE store_id = $1`,

  // ─── Ahora sí, las líneas y las ventas ────────────────────────────────────
  `DELETE FROM sale_items WHERE sale_id IN (
     SELECT id FROM sales WHERE store_id = $1)`,
  `DELETE FROM sales WHERE store_id = $1`,

  // ─── Personal ─────────────────────────────────────────────────────────────
  `DELETE FROM employee_documents WHERE employee_id IN (
     SELECT id FROM employees WHERE store_id = $1)`,
  `DELETE FROM employee_leaves WHERE employee_id IN (
     SELECT id FROM employees WHERE store_id = $1)`,
  `DELETE FROM employee_leave_types WHERE store_id = $1`,
  `DELETE FROM employee_attendance WHERE employee_id IN (
     SELECT id FROM employees WHERE store_id = $1)`,
  `DELETE FROM employee_schedules WHERE employee_id IN (
     SELECT id FROM employees WHERE store_id = $1)`,
  `DELETE FROM employee_compensation WHERE employee_id IN (
     SELECT id FROM employees WHERE store_id = $1)`,
  `DELETE FROM employee_contracts WHERE employee_id IN (
     SELECT id FROM employees WHERE store_id = $1)`,
  `DELETE FROM employee_status_history WHERE employee_id IN (
     SELECT id FROM employees WHERE store_id = $1)`,
  `DELETE FROM employee_positions WHERE employee_id IN (
     SELECT id FROM employees WHERE store_id = $1)`,
  `DELETE FROM employee_branches WHERE employee_id IN (
     SELECT id FROM employees WHERE store_id = $1)`,
  `DELETE FROM employee_users WHERE employee_id IN (
     SELECT id FROM employees WHERE store_id = $1)`,
  `DELETE FROM employees WHERE store_id = $1`,
  `DELETE FROM positions WHERE store_id = $1`,
  `DELETE FROM departments WHERE store_id = $1`,

  // ─── Clientes y proveedores ───────────────────────────────────────────────
  `DELETE FROM customer_addresses WHERE customer_id IN (
     SELECT id FROM customers WHERE store_id = $1)`,
  `DELETE FROM customers WHERE store_id = $1`,
  `DELETE FROM supplier_credit_accounts WHERE store_id = $1`,
  `DELETE FROM supplier_products WHERE supplier_id IN (
     SELECT id FROM suppliers WHERE store_id = $1)`,
  `DELETE FROM supplier_addresses WHERE supplier_id IN (
     SELECT id FROM suppliers WHERE store_id = $1)`,
  `DELETE FROM supplier_contacts WHERE supplier_id IN (
     SELECT id FROM suppliers WHERE store_id = $1)`,
  `DELETE FROM suppliers WHERE store_id = $1`,

  // ─── Promociones ──────────────────────────────────────────────────────────
  `DELETE FROM promotion_products WHERE promotion_id IN (
     SELECT id FROM promotions WHERE store_id = $1)`,
  `DELETE FROM promotion_categories WHERE promotion_id IN (
     SELECT id FROM promotions WHERE store_id = $1)`,
  `DELETE FROM promotions WHERE store_id = $1`,

  // ─── Catálogo ─────────────────────────────────────────────────────────────
  `DELETE FROM product_barcodes WHERE store_id = $1`,
  `DELETE FROM product_price_history WHERE store_id = $1`,
  `DELETE FROM product_cost_history WHERE store_id = $1`,
  `DELETE FROM product_variant_taxes WHERE product_variant_id IN (
     SELECT id FROM product_variants WHERE store_id = $1)`,
  `DELETE FROM price_list_items WHERE price_list_id IN (
     SELECT id FROM price_lists WHERE store_id = $1)`,
  `DELETE FROM price_lists WHERE store_id = $1`,
  `DELETE FROM product_variants WHERE store_id = $1`,
  `DELETE FROM products WHERE store_id = $1`,
  `UPDATE categories SET parent_id = NULL WHERE store_id = $1`,
  `DELETE FROM categories WHERE store_id = $1`,
  `DELETE FROM brands WHERE store_id = $1`,
  `DELETE FROM units WHERE store_id = $1`,
  `DELETE FROM taxes WHERE store_id = $1`,
  `DELETE FROM payment_methods WHERE store_id = $1`,

  // ─── El plan de cuentas, al final del libro ───────────────────────────────
  //
  // Después de los gastos y de los bancos: las categorías de gasto y las cuentas
  // financieras apuntan a una cuenta contable.
  `DELETE FROM financial_accounts WHERE store_id = $1`,
  `DELETE FROM accounting_account_mappings WHERE store_id = $1`,
  `DELETE FROM accounting_periods WHERE store_id = $1`,
  `DELETE FROM accounting_journals WHERE store_id = $1`,
  // El plan es jerárquico: primero se sueltan las madres.
  `UPDATE accounts SET parent_id = NULL WHERE store_id = $1`,
  `DELETE FROM accounts WHERE store_id = $1`,

  // ─── La tienda ────────────────────────────────────────────────────────────
  `DELETE FROM exchange_rates WHERE store_id = $1`,
  `DELETE FROM document_sequences WHERE store_id = $1`,
  `DELETE FROM audit_logs WHERE store_id = $1`,
  `DELETE FROM notification_preferences WHERE store_id = $1`,
  `DELETE FROM notifications WHERE store_id = $1`,
  `DELETE FROM attachments WHERE store_id = $1`,
  `DELETE FROM idempotency_keys WHERE store_id = $1`,
  `DELETE FROM user_invitations WHERE store_id = $1`,
  `DELETE FROM platform_payments WHERE charge_id IN (
     SELECT id FROM platform_charges WHERE store_id = $1)`,
  `DELETE FROM platform_charges WHERE store_id = $1`,
  `DELETE FROM store_limits WHERE store_id = $1`,
  `DELETE FROM store_modules WHERE store_id = $1`,
  `DELETE FROM store_subscriptions WHERE store_id = $1`,
  `DELETE FROM branch_settings WHERE store_branch_id IN (
     SELECT id FROM store_branches WHERE store_id = $1)`,
  `DELETE FROM store_branches WHERE store_id = $1`,
  `DELETE FROM store_settings WHERE store_id = $1`,
  `DELETE FROM users_tenants_stores WHERE store_id = $1`,
  `DELETE FROM stores WHERE id = $1`,
];

/**
 * Los usuarios de la demo.
 *
 * Van al final y aparte: el dueño y los vendedores son filas de `users`, que no
 * pertenece a la tienda. Se reconocen por el dominio del correo, que es
 * inventado a propósito (`.test` está reservado y nunca va a ser real).
 */
const USER_STATEMENTS: string[] = [
  `DELETE FROM users_tenants_stores WHERE user_tenant_id IN (
     SELECT ut.id FROM users_tenants ut JOIN users u ON u.id = ut.user_id
      WHERE u.email LIKE $1)`,
  `DELETE FROM user_sessions WHERE user_id IN (
     SELECT id FROM users WHERE email LIKE $1)`,
  `DELETE FROM password_reset_tokens WHERE user_id IN (
     SELECT id FROM users WHERE email LIKE $1)`,
  `DELETE FROM users_tenants WHERE user_id IN (
     SELECT id FROM users WHERE email LIKE $1)`,
  `DELETE FROM users WHERE email LIKE $1`,
];

export const resetDemo = async (dataSource: DataSource): Promise<boolean> => {
  const domain = DEMO.ownerEmail.slice(DEMO.ownerEmail.indexOf('@'));

  const found = await dataSource.query<{ id: string }[]>(
    `SELECT s.id::text AS id
       FROM stores s
       JOIN users_tenants ut ON ut.id = s.user_tenant_id
       JOIN users u ON u.id = ut.user_id
      WHERE u.email = $1`,
    [DEMO.ownerEmail],
  );

  if (found.length === 0) {
    log('reinicio', 'no hay tienda demo que borrar');
  } else {
    const storeId = Number(found[0].id);

    for (const statement of STATEMENTS) {
      try {
        await dataSource.query(statement, [storeId]);
      } catch (error) {
        // Una tabla o columna que no existe en este esquema no es un fallo del
        // reinicio: el modelo crece y esta lista se queda atrás. Lo que sí
        // importa es enterarse de cuál, para arreglarla — de ahí el aviso.
        const message = error instanceof Error ? error.message : String(error);
        if (!message.includes('does not exist')) throw error;
        log('reinicio', `se salta: ${message.split('\n')[0]}`);
      }
    }

    log('reinicio', `tienda ${storeId} borrada`);
  }

  for (const statement of USER_STATEMENTS) {
    try {
      await dataSource.query(statement, [`%${domain}`]);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes('does not exist')) throw error;
    }
  }

  log('reinicio', `usuarios de ${domain} borrados`);
  return found.length > 0;
};
