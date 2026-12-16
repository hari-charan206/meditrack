-- 230_v_low_stock_reorder.sql
-- Medicines at or below their reorder point, with a suggested order quantity.
-- The suggestion is perishability-aware: a short-dated medicine is ordered to a
-- smaller cover, so the pharmacy does not buy stock it will have to write off.

\set ON_ERROR_STOP on

CREATE OR REPLACE VIEW inventory.v_low_stock_reorder AS
WITH stock AS (
    -- Every medicine/branch pair that has ever held stock must keep a row, so a
    -- medicine that has sold out still suggests a reorder instead of vanishing.
    SELECT
        p.medicine_id,
        p.branch_id,
        coalesce(sum(b.qty_on_hand), 0) AS qty_on_hand,
        coalesce(sum(b.qty_on_hand * b.cost_price), 0) AS stock_value,
        min(b.expiry_date) FILTER (WHERE b.qty_on_hand > 0) AS earliest_expiry
    FROM (SELECT DISTINCT medicine_id, branch_id FROM inventory.batches) p
    LEFT JOIN inventory.batches b
           ON b.medicine_id = p.medicine_id
          AND b.branch_id = p.branch_id
          AND b.status IN ('active', 'quarantine')
          -- Expired stock cannot be sold, so it must not mask a shortage.
          AND b.expiry_date >= CURRENT_DATE
    GROUP BY p.medicine_id, p.branch_id
),
recent_sales AS (
    SELECT si.medicine_id, s.branch_id, sum(si.qty) AS sold_90d
    FROM sales.sale_items si
    JOIN sales.sales s ON s.sale_id = si.sale_id AND s.sale_date = si.sale_date
    WHERE s.sale_date >= CURRENT_DATE - 90 AND s.status = 'completed'
    GROUP BY si.medicine_id, s.branch_id
)
SELECT
    m.medicine_id,
    m.sku,
    m.name        AS medicine_name,
    m.schedule,
    st.branch_id,
    br.code       AS branch_code,
    st.qty_on_hand,
    m.reorder_point,
    m.reorder_qty,
    round(coalesce(rs.sold_90d, 0) / 90.0, 2) AS avg_daily_sales,
    st.earliest_expiry,
    (st.earliest_expiry - CURRENT_DATE) AS days_to_expiry,
    CASE
        -- short-dated stock: order at most 30 days of cover
        WHEN st.earliest_expiry IS NOT NULL AND st.earliest_expiry <= CURRENT_DATE + 60
            THEN greatest(0, ceil(coalesce(rs.sold_90d, 0) / 90.0 * 30) - st.qty_on_hand)
        ELSE greatest(
            m.reorder_qty,
            ceil(coalesce(rs.sold_90d, 0) / 90.0 * 45) - st.qty_on_hand
        )
    END AS suggested_qty,
    m.reorder_point - st.qty_on_hand AS shortfall,
    round((m.reorder_point - st.qty_on_hand) * coalesce(last_cost.price, 0), 2) AS shortfall_value
FROM stock st
JOIN inventory.medicines m ON m.medicine_id = st.medicine_id
JOIN inventory.branches  br ON br.branch_id = st.branch_id
LEFT JOIN recent_sales rs ON rs.medicine_id = st.medicine_id AND rs.branch_id = st.branch_id
LEFT JOIN LATERAL (
    SELECT sp.price
    FROM inventory.supplier_prices sp
    WHERE sp.medicine_id = st.medicine_id AND sp.valid_to IS NULL
    ORDER BY sp.price ASC
    LIMIT 1
) last_cost ON true
WHERE m.is_active
  AND st.qty_on_hand <= m.reorder_point
ORDER BY st.branch_id, (m.reorder_point - st.qty_on_hand) DESC;

COMMENT ON VIEW inventory.v_low_stock_reorder IS
    'Items at or below reorder point with a perishability-aware suggested order quantity.';
