-- Siembra para verificar en el navegador /empleados y /comisiones.
--
-- Va por SQL y no por los servicios porque lo que se está verificando es la
-- interfaz: las escrituras que importan —fichar, autorizar, liquidar, calcular—
-- las hace el navegador contra los resolvers de verdad. Esto solo pone el
-- escenario. Se borra entero al final con limpiar-staff-ui.sql.

BEGIN;

-- ─── Catálogo mínimo para poder vender ──────────────────────────────────────

INSERT INTO payment_methods (uuid, store_id, code, name, type, allows_change)
VALUES
  (gen_random_uuid(), 13, 'EFECTIVO', 'Efectivo', 'CASH', true),
  (gen_random_uuid(), 13, 'TRANSFER', 'Transferencia', 'BANK_TRANSFER', false)
ON CONFLICT DO NOTHING;

INSERT INTO categories (uuid, store_id, name, code, is_active)
VALUES (gen_random_uuid(), 13, 'Ferretería', 'FERR', true);

INSERT INTO products (uuid, store_id, category_id, name, has_variants)
SELECT gen_random_uuid(), 13, c.id, 'Martillo de uña', false
  FROM categories c WHERE c.store_id = 13 AND c.code = 'FERR';

INSERT INTO product_variants
  (uuid, store_id, product_id, sku, name, cost_price, base_price, is_default)
SELECT gen_random_uuid(), 13, p.id, 'MART-001', 'Unidad', 180, 320, true
  FROM products p WHERE p.store_id = 13 AND p.name = 'Martillo de uña';

-- ─── Áreas, cargos y clases de permiso ──────────────────────────────────────

INSERT INTO departments (uuid, store_id, name, description)
VALUES
  (gen_random_uuid(), 13, 'Ventas', 'Mostrador y atención al cliente'),
  (gen_random_uuid(), 13, 'Bodega', 'Recepción y despacho');

INSERT INTO positions (uuid, store_id, department_id, name, description)
SELECT gen_random_uuid(), 13, d.id, 'Vendedor de mostrador', 'Atiende y cobra'
  FROM departments d WHERE d.store_id = 13 AND d.name = 'Ventas';

INSERT INTO positions (uuid, store_id, department_id, name, description)
SELECT gen_random_uuid(), 13, d.id, 'Bodeguero', 'Recibe y despacha'
  FROM departments d WHERE d.store_id = 13 AND d.name = 'Bodega';

INSERT INTO employee_leave_types
  (uuid, store_id, name, description, is_paid, requires_approval)
VALUES
  (gen_random_uuid(), 13, 'Vacaciones', 'Descanso anual', true, true),
  (gen_random_uuid(), 13, 'Permiso sin goce', 'Días no pagados', false, true),
  (gen_random_uuid(), 13, 'Enfermedad', 'Con constancia médica', true, false);

-- ─── Cuatro personas, cada una con su hueco a propósito ─────────────────────
--
-- Ana:    completa. Contrato indefinido, sueldo, horario, turno abierto de hoy.
-- Bayardo: contrato por vencer en 12 días. Es el aviso de renovación.
-- Carla:  sin contrato. Es el aviso de "trabaja sin papel".
-- Dionisio: ya no trabaja. Comprueba que el expediente se queda.

INSERT INTO employees
  (uuid, store_id, employee_code, identity_document, firstname, lastname,
   email, phone, birth_date, hire_date, status, address,
   emergency_contact_name, emergency_contact_phone)
VALUES
  (gen_random_uuid(), 13, 'EMP-001', '001-010190-1000A', 'Ana', 'Rugama',
   'ana@martillo.test', '88880001', '1990-01-01', '2023-02-01', 'ACTIVE',
   'Barrio Monseñor Lezcano', 'María Rugama', '88880011'),
  (gen_random_uuid(), 13, 'EMP-002', '001-020288-2000B', 'Bayardo', 'Solís',
   'bayardo@martillo.test', '88880002', '1988-02-02', '2025-03-15', 'ACTIVE',
   NULL, NULL, NULL),
  (gen_random_uuid(), 13, 'EMP-003', NULL, 'Carla', 'Mendoza',
   NULL, '88880003', NULL, '2026-06-01', 'ACTIVE', NULL, NULL, NULL),
  (gen_random_uuid(), 13, 'EMP-004', NULL, 'Dionisio', 'Pavón',
   NULL, '88880004', NULL, '2022-01-10', 'TERMINATED', NULL, NULL, NULL);

UPDATE employees SET termination_date = '2026-04-30'
 WHERE store_id = 13 AND employee_code = 'EMP-004';

-- Todas en la sucursal principal.
INSERT INTO employee_branches (employee_id, store_branch_id, is_primary, start_date)
SELECT e.id, 4, true, e.hire_date FROM employees e WHERE e.store_id = 13;

-- Cargos.
INSERT INTO employee_positions (employee_id, position_id, start_date, is_primary)
SELECT e.id, p.id, e.hire_date, true
  FROM employees e
  JOIN positions p ON p.store_id = 13 AND p.name = 'Vendedor de mostrador'
 WHERE e.store_id = 13 AND e.employee_code IN ('EMP-001', 'EMP-002');

INSERT INTO employee_positions (employee_id, position_id, start_date, is_primary)
SELECT e.id, p.id, e.hire_date, true
  FROM employees e
  JOIN positions p ON p.store_id = 13 AND p.name = 'Bodeguero'
 WHERE e.store_id = 13 AND e.employee_code = 'EMP-003';

-- Ana lleva el punto de venta: se le enlaza al usuario dueño para que sus
-- ventas se le atribuyan aunque no haya vendedor explícito.
INSERT INTO employee_users (employee_id, user_id)
SELECT e.id, 11 FROM employees e
 WHERE e.store_id = 13 AND e.employee_code = 'EMP-001';

-- ─── Contratos ──────────────────────────────────────────────────────────────

INSERT INTO employee_contracts
  (uuid, employee_id, contract_type, start_date, end_date, salary,
   currency_code, working_hours, status)
SELECT gen_random_uuid(), e.id, 'PERMANENT', '2023-02-01', NULL, 12000,
       'NIO', 48, 'ACTIVE'
  FROM employees e WHERE e.store_id = 13 AND e.employee_code = 'EMP-001';

-- Vence en doce días: dentro de la ventana de aviso de treinta.
INSERT INTO employee_contracts
  (uuid, employee_id, contract_type, start_date, end_date, salary,
   currency_code, working_hours, status)
SELECT gen_random_uuid(), e.id, 'FIXED_TERM', '2025-03-15',
       (CURRENT_TIMESTAMP AT TIME ZONE 'America/Managua')::date + 12, 9000,
       'NIO', 48, 'ACTIVE'
  FROM employees e WHERE e.store_id = 13 AND e.employee_code = 'EMP-002';

-- ─── Lo que cobran ──────────────────────────────────────────────────────────

INSERT INTO employee_compensation
  (uuid, employee_id, compensation_type, amount, currency_code, effective_from)
SELECT gen_random_uuid(), e.id, 'BASE_SALARY', 12000, 'NIO', '2023-02-01'
  FROM employees e WHERE e.store_id = 13 AND e.employee_code = 'EMP-001';

INSERT INTO employee_compensation
  (uuid, employee_id, compensation_type, amount, currency_code, effective_from)
SELECT gen_random_uuid(), e.id, 'ALLOWANCE', 1500, 'NIO', '2024-01-01'
  FROM employees e WHERE e.store_id = 13 AND e.employee_code = 'EMP-001';

INSERT INTO employee_compensation
  (uuid, employee_id, compensation_type, amount, currency_code, effective_from)
SELECT gen_random_uuid(), e.id, 'BASE_SALARY', 9000, 'NIO', '2025-03-15'
  FROM employees e WHERE e.store_id = 13 AND e.employee_code = 'EMP-002';

-- ─── Horario de Ana: lunes a sábado, domingo libre ──────────────────────────

INSERT INTO employee_schedules
  (employee_id, day_of_week, start_time, end_time, break_start_time,
   break_end_time, is_day_off)
SELECT e.id, d.day, '08:00', '17:00', '12:00', '13:00', false
  FROM employees e
  CROSS JOIN (VALUES (1), (2), (3), (4), (5), (6)) AS d(day)
 WHERE e.store_id = 13 AND e.employee_code = 'EMP-001';

INSERT INTO employee_schedules (employee_id, day_of_week, is_day_off)
SELECT e.id, 0, true FROM employees e
 WHERE e.store_id = 13 AND e.employee_code = 'EMP-001';

-- ─── Asistencia ─────────────────────────────────────────────────────────────
--
-- Ana: dos jornadas cerradas, una con media hora extra. Bayardo: una llegada
-- tarde. Carla: un turno que quedó abierto **de anteayer** — el error que la
-- pantalla tiene que gritar, porque esas horas no cuentan mientras siga así.

INSERT INTO employee_attendance
  (uuid, employee_id, store_branch_id, check_in, check_out, worked_minutes,
   overtime_minutes, status, notes)
SELECT gen_random_uuid(), e.id, 4,
       ((CURRENT_DATE - 3) + time '08:00') AT TIME ZONE 'America/Managua',
       ((CURRENT_DATE - 3) + time '17:30') AT TIME ZONE 'America/Managua',
       510, 30, 'PRESENT', NULL
  FROM employees e WHERE e.store_id = 13 AND e.employee_code = 'EMP-001';

INSERT INTO employee_attendance
  (uuid, employee_id, store_branch_id, check_in, check_out, worked_minutes,
   overtime_minutes, status, notes)
SELECT gen_random_uuid(), e.id, 4,
       ((CURRENT_DATE - 2) + time '08:05') AT TIME ZONE 'America/Managua',
       ((CURRENT_DATE - 2) + time '17:00') AT TIME ZONE 'America/Managua',
       475, 0, 'PRESENT', NULL
  FROM employees e WHERE e.store_id = 13 AND e.employee_code = 'EMP-001';

INSERT INTO employee_attendance
  (uuid, employee_id, store_branch_id, check_in, check_out, worked_minutes,
   overtime_minutes, status, notes)
SELECT gen_random_uuid(), e.id, 4,
       ((CURRENT_DATE - 2) + time '09:40') AT TIME ZONE 'America/Managua',
       ((CURRENT_DATE - 2) + time '17:00') AT TIME ZONE 'America/Managua',
       380, 0, 'LATE', 'Se le fue el bus'
  FROM employees e WHERE e.store_id = 13 AND e.employee_code = 'EMP-002';

-- El turno que nadie cerró.
INSERT INTO employee_attendance
  (uuid, employee_id, store_branch_id, check_in, check_out, worked_minutes,
   overtime_minutes, status, notes)
SELECT gen_random_uuid(), e.id, 4,
       ((CURRENT_DATE - 2) + time '08:00') AT TIME ZONE 'America/Managua',
       NULL, 0, 0, 'PRESENT', NULL
  FROM employees e WHERE e.store_id = 13 AND e.employee_code = 'EMP-003';

-- ─── Permisos ───────────────────────────────────────────────────────────────

INSERT INTO employee_leaves
  (uuid, employee_id, leave_type_id, start_date, end_date, status, reason)
SELECT gen_random_uuid(), e.id, t.id,
       (CURRENT_DATE + 4), (CURRENT_DATE + 6), 'PENDING',
       'Cita médica y trámite en el INSS'
  FROM employees e
  JOIN employee_leave_types t ON t.store_id = 13 AND t.name = 'Vacaciones'
 WHERE e.store_id = 13 AND e.employee_code = 'EMP-002';

INSERT INTO employee_leaves
  (uuid, employee_id, leave_type_id, start_date, end_date, status, reason,
   approved_by, approved_at)
SELECT gen_random_uuid(), e.id, t.id,
       (CURRENT_DATE - 10), (CURRENT_DATE - 9), 'APPROVED',
       'Gripe con constancia', 11, CURRENT_TIMESTAMP - interval '11 days'
  FROM employees e
  JOIN employee_leave_types t ON t.store_id = 13 AND t.name = 'Enfermedad'
 WHERE e.store_id = 13 AND e.employee_code = 'EMP-001';

INSERT INTO employee_leaves
  (uuid, employee_id, leave_type_id, start_date, end_date, status, reason)
SELECT gen_random_uuid(), e.id, t.id,
       CURRENT_DATE, CURRENT_DATE, 'PENDING', 'Diligencia personal'
  FROM employees e
  JOIN employee_leave_types t
    ON t.store_id = 13 AND t.name = 'Permiso sin goce'
 WHERE e.store_id = 13 AND e.employee_code = 'EMP-003';

-- ─── Papeles ────────────────────────────────────────────────────────────────

INSERT INTO employee_documents
  (uuid, employee_id, document_type, name, file_url, expires_at)
SELECT gen_random_uuid(), e.id, 'IDENTITY', 'Cédula de identidad',
       'https://ejemplo.test/cedula-ana.pdf', NULL
  FROM employees e WHERE e.store_id = 13 AND e.employee_code = 'EMP-001';

-- Caduca en ocho días: entra en el aviso.
INSERT INTO employee_documents
  (uuid, employee_id, document_type, name, file_url, expires_at)
SELECT gen_random_uuid(), e.id, 'MEDICAL', 'Certificado de salud',
       'https://ejemplo.test/salud-ana.pdf',
       (CURRENT_TIMESTAMP AT TIME ZONE 'America/Managua')::date + 8
  FROM employees e WHERE e.store_id = 13 AND e.employee_code = 'EMP-001';

-- ─── Plan de comisión ───────────────────────────────────────────────────────
--
-- Cinco por ciento en todo y ocho en ferretería: el caso que enseña que las
-- reglas de porcentaje **compiten** y no se suman.

INSERT INTO commission_plans (uuid, store_id, name, code, description)
VALUES (gen_random_uuid(), 13, 'Mostrador', 'MOSTRADOR',
        '5 % de lo cobrado, 8 % en ferretería');

INSERT INTO commission_rules
  (uuid, commission_plan_id, rule_type, percentage, priority)
SELECT gen_random_uuid(), p.id, 'SALE_PERCENTAGE', 5, 0
  FROM commission_plans p WHERE p.store_id = 13 AND p.code = 'MOSTRADOR';

INSERT INTO commission_rules
  (uuid, commission_plan_id, rule_type, percentage, category_id, priority)
SELECT gen_random_uuid(), p.id, 'CATEGORY_PERCENTAGE', 8, c.id, 10
  FROM commission_plans p
  JOIN categories c ON c.store_id = 13 AND c.code = 'FERR'
 WHERE p.store_id = 13 AND p.code = 'MOSTRADOR';

-- Solo Ana tiene plan. Bayardo vende sin plan: es el segundo aviso.
INSERT INTO employee_commission_plans
  (employee_id, commission_plan_id, valid_from, is_active)
SELECT e.id, p.id, '2026-01-01', true
  FROM employees e
  JOIN commission_plans p ON p.store_id = 13 AND p.code = 'MOSTRADOR'
 WHERE e.store_id = 13 AND e.employee_code = 'EMP-001';

-- ─── Dos ventas: una de contado y una al fiado a medio cobrar ───────────────

INSERT INTO sales
  (uuid, store_id, store_branch_id, created_by, sale_number, status,
   currency_code, subtotal, discount_total, tax_total, total, paid_total,
   change_total, credit_amount, completed_at)
VALUES
  (gen_random_uuid(), 13, 4, 11, 'V-000001', 'COMPLETED', 'NIO',
   3200, 0, 480, 3680, 3680, 0, 0,
   ((CURRENT_DATE - 5) + time '15:00') AT TIME ZONE 'America/Managua'),
  (gen_random_uuid(), 13, 4, 11, 'V-000002', 'COMPLETED', 'NIO',
   10000, 0, 1500, 11500, 4600, 0, 6900,
   ((CURRENT_DATE - 4) + time '11:00') AT TIME ZONE 'America/Managua');

INSERT INTO sale_items
  (uuid, sale_id, product_variant_id, product_name, sku, quantity, unit_price,
   discount_amount, tax_amount, subtotal, total, cost_price_snapshot)
SELECT gen_random_uuid(), s.id, v.id, 'Martillo de uña', 'MART-001',
       10, 320, 0, 480, 3200, 3680, 180
  FROM sales s
  JOIN product_variants v ON v.store_id = 13 AND v.sku = 'MART-001'
 WHERE s.store_id = 13 AND s.sale_number = 'V-000001';

INSERT INTO sale_items
  (uuid, sale_id, product_variant_id, product_name, sku, quantity, unit_price,
   discount_amount, tax_amount, subtotal, total, cost_price_snapshot)
SELECT gen_random_uuid(), s.id, v.id, 'Martillo de uña', 'MART-001',
       31.25, 320, 0, 1500, 10000, 11500, 180
  FROM sales s
  JOIN product_variants v ON v.store_id = 13 AND v.sku = 'MART-001'
 WHERE s.store_id = 13 AND s.sale_number = 'V-000002';

INSERT INTO sale_payments
  (uuid, sale_id, payment_method_id, amount, currency_code, status, paid_at)
SELECT gen_random_uuid(), s.id, m.id, 3680, 'NIO', 'COMPLETED', s.completed_at
  FROM sales s
  JOIN payment_methods m ON m.store_id = 13 AND m.code = 'EFECTIVO'
 WHERE s.store_id = 13 AND s.sale_number = 'V-000001';

-- Del fiado se abonaron 4 600 de 11 500: exactamente el cuarenta por ciento.
INSERT INTO sale_payments
  (uuid, sale_id, payment_method_id, amount, currency_code, status, paid_at)
SELECT gen_random_uuid(), s.id, m.id, 4600, 'NIO', 'COMPLETED',
       s.completed_at + interval '1 day'
  FROM sales s
  JOIN payment_methods m ON m.store_id = 13 AND m.code = 'EFECTIVO'
 WHERE s.store_id = 13 AND s.sale_number = 'V-000002';

-- Las dos son de Ana.
INSERT INTO sale_sellers (sale_id, employee_id, is_primary, allocation_percentage)
SELECT s.id, e.id, true, 100
  FROM sales s
  JOIN employees e ON e.store_id = 13 AND e.employee_code = 'EMP-001'
 WHERE s.store_id = 13 AND s.sale_number IN ('V-000001', 'V-000002');

-- ─── La cuenta de fiado ─────────────────────────────────────────────────────
--
-- **Sin esto la venta al fiado parece cobrada entera.** El motor calcula lo
-- cobrado como `abonado + (fiado − lo que sigue abierto)`, y lo que sigue
-- abierto sale de la cuenta de crédito del cliente. Sembrar la venta sin su
-- cargo de crédito daba 800 córdobas de comisión en vez de 320: el ocho por
-- ciento de los diez mil enteros en vez del ocho por ciento de lo cobrado.

INSERT INTO customers (uuid, store_id, type, firstname, lastname, credit_enabled)
VALUES (gen_random_uuid(), 13, 'PERSON', 'Roberto', 'Cuadra', true);

INSERT INTO customer_credit_accounts
  (uuid, store_id, customer_id, credit_limit, current_balance, status)
SELECT gen_random_uuid(), 13, c.id, 20000, 6900, 'ACTIVE'
  FROM customers c WHERE c.store_id = 13 AND c.firstname = 'Roberto';

INSERT INTO customer_credit_transactions
  (uuid, credit_account_id, sale_id, transaction_type, amount, balance_after,
   store_branch_id, due_date, created_by, created_at)
SELECT gen_random_uuid(), a.id, s.id, 'CHARGE', 6900, 6900, 4,
       (CURRENT_DATE + 26), 11, s.completed_at
  FROM customer_credit_accounts a
  JOIN customers c ON c.id = a.customer_id
  JOIN sales s ON s.store_id = 13 AND s.sale_number = 'V-000002'
 WHERE a.store_id = 13 AND c.firstname = 'Roberto';

UPDATE sales s SET customer_id = c.id
  FROM customers c
 WHERE c.store_id = 13 AND c.firstname = 'Roberto'
   AND s.store_id = 13 AND s.sale_number = 'V-000002';

-- ─── Una venta de Bayardo, que no tiene plan ────────────────────────────────
--
-- Es lo que hace que el aviso de "vende sin plan" tenga a quién señalar: sin
-- una venta suya, el aviso no sale y no se puede comprobar.

INSERT INTO sales
  (uuid, store_id, store_branch_id, created_by, sale_number, status,
   currency_code, subtotal, discount_total, tax_total, total, paid_total,
   change_total, credit_amount, completed_at)
VALUES
  (gen_random_uuid(), 13, 4, 11, 'V-000003', 'COMPLETED', 'NIO',
   1600, 0, 240, 1840, 1840, 0, 0,
   ((CURRENT_DATE - 3) + time '10:00') AT TIME ZONE 'America/Managua');

INSERT INTO sale_items
  (uuid, sale_id, product_variant_id, product_name, sku, quantity, unit_price,
   discount_amount, tax_amount, subtotal, total, cost_price_snapshot)
SELECT gen_random_uuid(), s.id, v.id, 'Martillo de uña', 'MART-001',
       5, 320, 0, 240, 1600, 1840, 180
  FROM sales s
  JOIN product_variants v ON v.store_id = 13 AND v.sku = 'MART-001'
 WHERE s.store_id = 13 AND s.sale_number = 'V-000003';

INSERT INTO sale_payments
  (uuid, sale_id, payment_method_id, amount, currency_code, status, paid_at)
SELECT gen_random_uuid(), s.id, m.id, 1840, 'NIO', 'COMPLETED', s.completed_at
  FROM sales s
  JOIN payment_methods m ON m.store_id = 13 AND m.code = 'EFECTIVO'
 WHERE s.store_id = 13 AND s.sale_number = 'V-000003';

INSERT INTO sale_sellers (sale_id, employee_id, is_primary, allocation_percentage)
SELECT s.id, e.id, true, 100
  FROM sales s
  JOIN employees e ON e.store_id = 13 AND e.employee_code = 'EMP-002'
 WHERE s.store_id = 13 AND s.sale_number = 'V-000003';

COMMIT;

\echo '--- sembrado ---'
SELECT 'empleados' AS que, count(*)::text AS cuantos FROM employees WHERE store_id = 13
UNION ALL SELECT 'contratos', count(*)::text FROM employee_contracts c
  JOIN employees e ON e.id = c.employee_id WHERE e.store_id = 13
UNION ALL SELECT 'jornadas', count(*)::text FROM employee_attendance a
  JOIN employees e ON e.id = a.employee_id WHERE e.store_id = 13
UNION ALL SELECT 'permisos', count(*)::text FROM employee_leaves l
  JOIN employees e ON e.id = l.employee_id WHERE e.store_id = 13
UNION ALL SELECT 'planes', count(*)::text FROM commission_plans WHERE store_id = 13
UNION ALL SELECT 'reglas', count(*)::text FROM commission_rules r
  JOIN commission_plans p ON p.id = r.commission_plan_id WHERE p.store_id = 13
UNION ALL SELECT 'ventas', count(*)::text FROM sales WHERE store_id = 13;
