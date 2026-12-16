-- 850_seed_demo_users.sql
-- One demo user per role, all with the password Medi@123 (bcrypt via pgcrypto).
--
-- Passwords are stored as bcrypt hashes produced by the database here because a
-- seed script cannot produce the backend's scrypt hash. The backend accepts both:
-- it verifies $scrypt... itself and delegates $2a/$2b hashes to crypt() in the
-- database. New users created through the API always get the scrypt format.

\set ON_ERROR_STOP on

INSERT INTO auth.users (username, email, full_name, password_hash, role_id, primary_branch_id,
                        data_scope, is_active, must_change_password)
SELECT v.username, v.email, v.full_name,
       crypt('Medi@123', gen_salt('bf', 10)),
       r.role_id,
       (SELECT branch_id FROM inventory.branches WHERE code = v.branch),
       v.scope::auth.scope_level,
       true, false
FROM (VALUES
    ('admin',       'admin@meditrack.local',       'Hari Charan',      'Admin',               'MTR-01', 'all'),
    ('pharmacist',  'pharmacist@meditrack.local',  'Dinesh',           'Pharmacist',          'MTR-01', 'branch'),
    ('cashier',     'cashier@meditrack.local',     'Koushik',          'Cashier',             'MTR-01', 'own'),
    ('store',       'store@meditrack.local',       'Akilesh',          'Store Manager',       'MTR-01', 'branch'),
    ('procurement', 'procurement@meditrack.local', 'Akilesh',          'Procurement Officer', 'MTR-01', 'branches')
) AS v(username, email, full_name, role_name, branch, scope)
JOIN auth.roles r ON r.name = v.role_name
ON CONFLICT (lower(username)) DO NOTHING;

-- The procurement officer covers two branches.
INSERT INTO auth.user_branch_access (user_id, branch_id)
SELECT u.user_id, b.branch_id
FROM auth.users u
JOIN inventory.branches b ON b.code IN ('MTR-01', 'MTR-02')
WHERE u.username = 'procurement'
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- Demo sales so the dashboard, charts and audit trail have real data.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    v_cashier uuid := (SELECT user_id FROM auth.users WHERE username = 'cashier');
    v_pharmacist uuid := (SELECT user_id FROM auth.users WHERE username = 'pharmacist');
    v_branch bigint := (SELECT branch_id FROM inventory.branches WHERE code = 'MTR-01');
    v_customer bigint := (SELECT customer_id FROM sales.customers WHERE code = 'C001');
BEGIN
    IF v_cashier IS NULL OR EXISTS (SELECT 1 FROM sales.sales) THEN
        RETURN;
    END IF;

    -- The actor is set for the triggers; the explicit parameters carry the same id.
    PERFORM set_config('app.user_id', v_cashier::text, true);
    PERFORM set_config('app.branch_id', v_branch::text, true);

    PERFORM sales.sp_dispense_medicine(
        v_branch, v_cashier,
        jsonb_build_array(jsonb_build_object(
            'medicine_id', (SELECT medicine_id FROM inventory.medicines WHERE sku = 'M001'),
            'qty', 10, 'discount_pct', 0)),
        v_customer, 'cash', NULL, 'Walk-in fever', NULL, 'seed-1');

    PERFORM sales.sp_dispense_medicine(
        v_branch, v_cashier,
        jsonb_build_array(
            jsonb_build_object('medicine_id', (SELECT medicine_id FROM inventory.medicines WHERE sku = 'M005'),
                               'qty', 6, 'discount_pct', 0),
            jsonb_build_object('medicine_id', (SELECT medicine_id FROM inventory.medicines WHERE sku = 'M008'),
                               'qty', 3, 'discount_pct', 0)),
        (SELECT customer_id FROM sales.customers WHERE code = 'C002'), 'upi', NULL, NULL, NULL, 'seed-2');

    PERFORM sales.sp_dispense_medicine(
        v_branch, v_cashier,
        jsonb_build_array(
            jsonb_build_object('medicine_id', (SELECT medicine_id FROM inventory.medicines WHERE sku = 'M009'),
                               'qty', 25, 'discount_pct', 0),
            jsonb_build_object('medicine_id', (SELECT medicine_id FROM inventory.medicines WHERE sku = 'M004'),
                               'qty', 5, 'discount_pct', 0)),
        (SELECT customer_id FROM sales.customers WHERE code = 'C004'), 'card', NULL, NULL, NULL, 'seed-3');

    PERFORM set_config('app.user_id', v_pharmacist::text, true);
    PERFORM set_config('app.user_id', '', true);
END $$;

-- Populate the analytical snapshots after the demo bills exist.
DO $$
BEGIN
    BEGIN REFRESH MATERIALIZED VIEW sales.mv_daily_sales; EXCEPTION WHEN OTHERS THEN NULL; END;
    BEGIN REFRESH MATERIALIZED VIEW sales.mv_abc_analysis; EXCEPTION WHEN OTHERS THEN NULL; END;
    BEGIN REFRESH MATERIALIZED VIEW sales.mv_expiry_loss; EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;
