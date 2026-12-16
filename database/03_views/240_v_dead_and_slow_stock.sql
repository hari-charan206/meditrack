-- 240_v_dead_and_slow_stock.sql
-- Capital asleep on the shelf: stock with no movement, or very little movement,
-- in the last N days. N comes from app.dead_stock_days (default 90) so the
-- admin can tune it without a deployment.

\set ON_ERROR_STOP on

CREATE OR REPLACE VIEW inventory.v_dead_and_slow_stock AS
WITH setting AS (
    SELECT coalesce(nullif(current_setting('app.dead_stock_days', true), '')::int, 90) AS days
),
movement AS (
    SELECT si.medicine_id,
           s.branch_id,
           sum(CASE WHEN s.sale_date >= CURRENT_DATE - (SELECT days FROM setting)
                    THEN si.qty ELSE 0 END) AS qty_sold_window,
           max(s.sale_date) AS last_sold_on,
           sum(CASE WHEN s.sale_date >= CURRENT_DATE - (SELECT days FROM setting)
                    THEN si.line_total ELSE 0 END) AS revenue_window
    FROM sales.sale_items si
    JOIN sales.sales s ON s.sale_id = si.sale_id AND s.sale_date = si.sale_date
    WHERE s.status <> 'void'
    GROUP BY si.medicine_id, s.branch_id
),
stock AS (
    SELECT b.medicine_id, b.branch_id,
           sum(b.qty_on_hand) AS qty_on_hand,
           sum(b.qty_on_hand * b.cost_price) AS stock_value,
           min(b.expiry_date) FILTER (WHERE b.qty_on_hand > 0) AS earliest_expiry
    FROM inventory.batches b
    WHERE b.qty_on_hand > 0 AND b.status IN ('active', 'quarantine')
    GROUP BY b.medicine_id, b.branch_id
)
SELECT
    s.medicine_id,
    m.sku,
    m.name AS medicine_name,
    s.branch_id,
    br.code AS branch_code,
    s.qty_on_hand,
    round(s.stock_value, 2) AS stock_value,
    coalesce(mv.qty_sold_window, 0) AS qty_sold_in_window,
    mv.last_sold_on,
    (CURRENT_DATE - mv.last_sold_on) AS days_since_last_sale,
    s.earliest_expiry,
    CASE
        WHEN mv.last_sold_on IS NULL THEN 'dead'
        WHEN mv.last_sold_on < CURRENT_DATE - (SELECT days FROM setting) THEN 'dead'
        WHEN coalesce(mv.qty_sold_window, 0) <= 2 THEN 'slow'
        ELSE 'moving'
    END AS movement_class
FROM stock s
JOIN inventory.medicines m ON m.medicine_id = s.medicine_id
JOIN inventory.branches  br ON br.branch_id = s.branch_id
LEFT JOIN movement mv ON mv.medicine_id = s.medicine_id AND mv.branch_id = s.branch_id
WHERE m.is_active;

COMMENT ON VIEW inventory.v_dead_and_slow_stock IS
    'Stock classification into dead / slow / moving using app.dead_stock_days (default 90).';
