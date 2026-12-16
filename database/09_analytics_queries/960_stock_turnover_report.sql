-- 960_stock_turnover_report.sql
-- Stock turnover and days of stock left, per medicine and branch.
-- turnover = annual COGS / average inventory value; days_left = stock / daily COGS.

\set ON_ERROR_STOP on

CREATE OR REPLACE VIEW reports.v_stock_turnover AS
WITH cogs AS (
    SELECT si.medicine_id, s.branch_id,
           sum(si.qty)                          AS units_365,
           sum(si.qty * si.cost_price)          AS cogs_365
    FROM sales.sale_items si
    JOIN sales.sales s ON s.sale_id = si.sale_id AND s.sale_date = si.sale_date
    WHERE s.status <> 'void'
      AND s.sale_date >= CURRENT_DATE - 365
    GROUP BY si.medicine_id, s.branch_id
),
stock AS (
    SELECT b.medicine_id, b.branch_id,
           sum(b.qty_on_hand)              AS qty_on_hand,
           sum(b.qty_on_hand * b.cost_price) AS stock_value
    FROM inventory.batches b
    WHERE b.qty_on_hand > 0 AND b.status IN ('active', 'quarantine')
    GROUP BY b.medicine_id, b.branch_id
)
SELECT
    m.medicine_id,
    m.sku,
    m.name AS medicine_name,
    st.branch_id,
    br.code AS branch_code,
    st.qty_on_hand,
    round(st.stock_value, 2) AS stock_value,
    coalesce(cg.units_365, 0) AS units_sold_365,
    round(coalesce(cg.cogs_365, 0), 2) AS cogs_365,
    CASE WHEN coalesce(cg.cogs_365, 0) > 0 AND st.stock_value > 0
         THEN round(cg.cogs_365 / st.stock_value, 2) ELSE 0 END AS turnover_ratio,
    CASE WHEN coalesce(cg.cogs_365, 0) > 0
         THEN round(st.stock_value / (cg.cogs_365 / 365.0), 0) ELSE NULL END AS days_of_stock_left,
    m.reorder_point
FROM stock st
JOIN inventory.medicines m ON m.medicine_id = st.medicine_id
JOIN inventory.branches br ON br.branch_id = st.branch_id
LEFT JOIN cogs cg ON cg.medicine_id = st.medicine_id AND cg.branch_id = st.branch_id
ORDER BY turnover_ratio ASC;

COMMENT ON VIEW reports.v_stock_turnover IS
    'Annual COGS over current stock value, with days of cover left.';
