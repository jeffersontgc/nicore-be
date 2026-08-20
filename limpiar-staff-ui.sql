-- Deja la tienda 13 como estaba antes de sembrar.
--
-- El orden es de hijo a padre: sin eso las claves ajenas lo paran a medias y
-- queda un escenario roto, que es peor que uno sucio.

BEGIN;

DELETE FROM commission_entries WHERE store_id = 13;
DELETE FROM commission_settlements WHERE store_id = 13;
DELETE FROM commission_rules
 WHERE commission_plan_id IN (SELECT id FROM commission_plans WHERE store_id = 13);
DELETE FROM employee_commission_plans
 WHERE commission_plan_id IN (SELECT id FROM commission_plans WHERE store_id = 13);
DELETE FROM commission_plans WHERE store_id = 13;

DELETE FROM cash_movements
 WHERE cash_session_id IN (
   SELECT s.id FROM cash_register_sessions s
     JOIN cash_registers r ON r.id = s.cash_register_id
    WHERE r.store_id = 13
 );
DELETE FROM cash_register_sessions
 WHERE cash_register_id IN (SELECT id FROM cash_registers WHERE store_id = 13);

DELETE FROM journal_entry_lines
 WHERE journal_entry_id IN (SELECT id FROM journal_entries WHERE store_id = 13);
DELETE FROM journal_entries WHERE store_id = 13;

DELETE FROM customer_credit_transactions
 WHERE credit_account_id IN (
   SELECT id FROM customer_credit_accounts WHERE store_id = 13
 );
DELETE FROM customer_credit_accounts WHERE store_id = 13;

DELETE FROM sale_payments
 WHERE sale_id IN (SELECT id FROM sales WHERE store_id = 13);
DELETE FROM sale_sellers
 WHERE sale_id IN (SELECT id FROM sales WHERE store_id = 13);
DELETE FROM sale_items
 WHERE sale_id IN (SELECT id FROM sales WHERE store_id = 13);
DELETE FROM sales WHERE store_id = 13;
DELETE FROM customers WHERE store_id = 13;

DELETE FROM employee_documents
 WHERE employee_id IN (SELECT id FROM employees WHERE store_id = 13);
DELETE FROM employee_leaves
 WHERE employee_id IN (SELECT id FROM employees WHERE store_id = 13);
DELETE FROM employee_leave_types WHERE store_id = 13;
DELETE FROM employee_attendance
 WHERE employee_id IN (SELECT id FROM employees WHERE store_id = 13);
DELETE FROM employee_schedules
 WHERE employee_id IN (SELECT id FROM employees WHERE store_id = 13);
DELETE FROM employee_compensation
 WHERE employee_id IN (SELECT id FROM employees WHERE store_id = 13);
DELETE FROM employee_contracts
 WHERE employee_id IN (SELECT id FROM employees WHERE store_id = 13);
DELETE FROM employee_status_history
 WHERE employee_id IN (SELECT id FROM employees WHERE store_id = 13);
DELETE FROM employee_positions
 WHERE employee_id IN (SELECT id FROM employees WHERE store_id = 13);
DELETE FROM employee_branches
 WHERE employee_id IN (SELECT id FROM employees WHERE store_id = 13);
DELETE FROM employee_users
 WHERE employee_id IN (SELECT id FROM employees WHERE store_id = 13);
DELETE FROM employees WHERE store_id = 13;

DELETE FROM positions WHERE store_id = 13;
DELETE FROM departments WHERE store_id = 13;

DELETE FROM inventory_movements
 WHERE product_variant_id IN (SELECT id FROM product_variants WHERE store_id = 13);
DELETE FROM inventory_balances
 WHERE product_variant_id IN (SELECT id FROM product_variants WHERE store_id = 13);
DELETE FROM product_variants WHERE store_id = 13;
DELETE FROM products WHERE store_id = 13;
DELETE FROM categories WHERE store_id = 13;
DELETE FROM payment_methods WHERE store_id = 13;

COMMIT;

\echo '--- limpio ---'
SELECT 'empleados' AS que, count(*)::text AS quedan FROM employees WHERE store_id = 13
UNION ALL SELECT 'planes', count(*)::text FROM commission_plans WHERE store_id = 13
UNION ALL SELECT 'comisiones', count(*)::text FROM commission_entries WHERE store_id = 13
UNION ALL SELECT 'ventas', count(*)::text FROM sales WHERE store_id = 13
UNION ALL SELECT 'asientos', count(*)::text FROM journal_entries WHERE store_id = 13
UNION ALL SELECT 'cargos', count(*)::text FROM positions WHERE store_id = 13
UNION ALL SELECT 'productos', count(*)::text FROM products WHERE store_id = 13;
