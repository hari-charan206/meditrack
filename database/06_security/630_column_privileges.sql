-- 630_column_privileges.sql
-- Hiding cost price and patient details.
--
-- Blueprint fix: column GRANTs only work per database role, and the API uses one
-- role for everybody. So masking has two layers:
--   1. column privileges for the read-only role (real protection at the DB);
--   2. masked views and auth.fn_field_mode() for the API role, keyed to the
--      logged-in user (the only way to mask per user with a shared DB account).

\set ON_ERROR_STOP on

-- Layer 1: the reporting role never sees cost, margin or patient contact data.
REVOKE SELECT ON inventory.batches FROM meditrack_readonly;
GRANT SELECT (batch_id, medicine_id, branch_id, location_id, supplier_id, batch_no,
              mfg_date, expiry_date, qty_on_hand, mrp, status, grn_id, received_at)
    ON inventory.batches TO meditrack_readonly;

REVOKE SELECT ON sales.customers FROM meditrack_readonly;
GRANT SELECT (customer_id, code, name, branch_id, is_patient, created_at)
    ON sales.customers TO meditrack_readonly;

REVOKE SELECT ON inventory.supplier_prices FROM meditrack_readonly;
GRANT SELECT (price_id, supplier_id, medicine_id, valid_from, valid_to)
    ON inventory.supplier_prices TO meditrack_readonly;

-- Layer 2: per-user masking through views. cost_price and margin are nulled for
-- anybody whose field mode is not 'show'.
CREATE OR REPLACE VIEW inventory.v_batches_masked AS
SELECT
    b.batch_id, b.medicine_id, b.branch_id, b.location_id, b.batch_no,
    b.mfg_date, b.expiry_date, b.qty_on_hand, b.mrp, b.status, b.received_at,
    CASE WHEN auth.fn_field_mode(auth.current_user_id(), 'cost_price') = 'show'
         THEN b.cost_price ELSE NULL END AS cost_price,
    CASE WHEN auth.fn_field_mode(auth.current_user_id(), 'cost_price') = 'show'
         THEN round(b.qty_on_hand * b.cost_price, 2) ELSE NULL END AS stock_value_at_cost
FROM inventory.batches b;

CREATE OR REPLACE VIEW sales.v_customers_masked AS
SELECT
    c.customer_id, c.code, c.name, c.branch_id, c.is_patient, c.created_at,
    CASE auth.fn_field_mode(auth.current_user_id(), 'patient_details')
        WHEN 'show' THEN c.phone
        WHEN 'mask' THEN CASE WHEN c.phone IS NOT NULL THEN '******' || right(c.phone, 3) END
        ELSE NULL END AS phone,
    CASE auth.fn_field_mode(auth.current_user_id(), 'patient_details')
        WHEN 'show' THEN c.address ELSE NULL END AS address,
    CASE auth.fn_field_mode(auth.current_user_id(), 'patient_details')
        WHEN 'show' THEN c.email ELSE NULL END AS email,
    CASE auth.fn_field_mode(auth.current_user_id(), 'patient_details')
        WHEN 'show' THEN c.date_of_birth ELSE NULL END AS date_of_birth,
    c.gender
FROM sales.customers c;

COMMENT ON VIEW inventory.v_batches_masked IS
    'Batches with cost price hidden unless auth.fn_field_mode(user, ''cost_price'') = show.';
COMMENT ON VIEW sales.v_customers_masked IS
    'Customers with contact details hidden or masked for roles without patient-details access.';
