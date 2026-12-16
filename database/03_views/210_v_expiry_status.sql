-- 210_v_expiry_status.sql
-- Expiry buckets that are mutually exclusive.
--
-- Blueprint fix: "expired, 30, 60, 90 days" read as open ranges would put a
-- batch 20 days from expiry into three buckets at once and triple every
-- dashboard figure. A batch now falls in exactly one bucket.
-- The enum is declared in severity order, so ORDER BY bucket works.

\set ON_ERROR_STOP on

CREATE OR REPLACE VIEW inventory.v_expiry_status AS
SELECT
    b.batch_id,
    b.batch_no,
    b.medicine_id,
    m.sku,
    m.name            AS medicine_name,
    m.schedule,
    b.branch_id,
    br.code           AS branch_code,
    b.supplier_id,
    b.qty_on_hand,
    b.cost_price,
    b.mrp,
    b.expiry_date,
    b.mfg_date,
    (b.expiry_date - CURRENT_DATE) AS days_to_expiry,
    CASE
        WHEN b.expiry_date < CURRENT_DATE                    THEN 'expired'
        WHEN b.expiry_date <= CURRENT_DATE + 30              THEN 'd30'
        WHEN b.expiry_date <= CURRENT_DATE + 60              THEN 'd60'
        WHEN b.expiry_date <= CURRENT_DATE + 90              THEN 'd90'
        ELSE 'safe'
    END::inventory.expiry_bucket AS bucket,
    b.status,
    round(b.qty_on_hand * b.cost_price, 2) AS stock_value_at_cost,
    round(b.qty_on_hand * b.mrp, 2)        AS stock_value_at_mrp
FROM inventory.batches b
JOIN inventory.medicines m ON m.medicine_id = b.medicine_id
JOIN inventory.branches  br ON br.branch_id = b.branch_id
WHERE b.qty_on_hand > 0;

COMMENT ON VIEW inventory.v_expiry_status IS
    'One row per batch with stock, in exactly one of: expired, d30, d60, d90, safe.';
