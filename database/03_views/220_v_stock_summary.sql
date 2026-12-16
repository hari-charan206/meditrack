-- 220_v_stock_summary.sql
-- Stock per medicine per branch, aggregated across batches, plus branch-total
-- and company-total rollups through GROUPING SETS. This is what the stock
-- overview and the medicine list read.

\set ON_ERROR_STOP on

CREATE OR REPLACE VIEW inventory.v_stock_summary AS
SELECT
    b.medicine_id,
    m.sku,
    m.name              AS medicine_name,
    m.schedule,
    m.reorder_point,
    m.reorder_qty,
    b.branch_id,
    br.code             AS branch_code,
    br.name             AS branch_name,
    count(*)            AS batch_count,
    sum(b.qty_on_hand)  AS qty_on_hand,
    sum(b.qty_on_hand * b.cost_price) AS stock_value_at_cost,
    sum(b.qty_on_hand * b.mrp)        AS stock_value_at_mrp,
    min(b.expiry_date) FILTER (WHERE b.qty_on_hand > 0) AS earliest_expiry,
    count(*) FILTER (WHERE b.expiry_date < CURRENT_DATE AND b.qty_on_hand > 0) AS expired_batches,
    count(*) FILTER (WHERE b.expiry_date >= CURRENT_DATE
                       AND b.expiry_date <= CURRENT_DATE + 90
                       AND b.qty_on_hand > 0) AS near_expiry_batches
FROM inventory.batches b
JOIN inventory.medicines m ON m.medicine_id = b.medicine_id
JOIN inventory.branches  br ON br.branch_id = b.branch_id
WHERE b.qty_on_hand > 0
GROUP BY GROUPING SETS (
    (b.medicine_id, m.sku, m.name, m.schedule, m.reorder_point, m.reorder_qty, b.branch_id, br.code, br.name),
    (b.medicine_id, m.sku, m.name, m.schedule, m.reorder_point, m.reorder_qty)
);

COMMENT ON VIEW inventory.v_stock_summary IS
    'Stock per medicine and branch; branch_id IS NULL rows are company totals.';
