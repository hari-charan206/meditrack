-- 940_expiry_loss_report.sql
-- Where the money is lost to expiry: by supplier, by category and by month, with
-- CUBE so the report shows supplier x category combinations and each subtotal.

\set ON_ERROR_STOP on

CREATE OR REPLACE VIEW reports.v_expiry_loss AS
SELECT
    s.name  AS supplier_name,
    c.name  AS category_name,
    l.month_start,
    grouping(s.name) AS supplier_is_subtotal,
    grouping(c.name) AS category_is_subtotal,
    round(sum(l.qty), 2)        AS expired_units,
    round(sum(l.loss_value), 2) AS loss_at_cost,
    count(DISTINCT l.medicine_id) AS medicines_affected
FROM (
    SELECT b.supplier_id, b.medicine_id,
           date_trunc('month', lg.created_at)::date AS month_start,
           abs(lg.qty_change) AS qty,
           abs(lg.qty_change) * lg.unit_cost AS loss_value
    FROM inventory.stock_ledger lg
    JOIN inventory.batches b ON b.batch_id = lg.batch_id
    WHERE lg.movement_type = 'write_off'
) l
LEFT JOIN inventory.suppliers s ON s.supplier_id = l.supplier_id
LEFT JOIN inventory.medicines m ON m.medicine_id = l.medicine_id
LEFT JOIN inventory.categories c ON c.category_id = m.category_id
GROUP BY CUBE (s.name, c.name, l.month_start)
ORDER BY loss_at_cost DESC NULLS LAST;

COMMENT ON VIEW reports.v_expiry_loss IS
    'Write-off value by supplier, category and month with CUBE subtotals.';
