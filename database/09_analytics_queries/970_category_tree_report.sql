-- 970_category_tree_report.sql
-- Recursive CTE over the category hierarchy: every category with its depth and
-- full path, plus the stock value and revenue that roll up into it.

\set ON_ERROR_STOP on

CREATE OR REPLACE VIEW reports.v_category_tree AS
WITH RECURSIVE tree AS (
    SELECT
        c.category_id,
        c.parent_id,
        c.code,
        c.name,
        1 AS depth,
        c.name::text AS path
    FROM inventory.categories c
    WHERE c.parent_id IS NULL

    UNION ALL

    SELECT
        c.category_id,
        c.parent_id,
        c.code,
        c.name,
        t.depth + 1,
        t.path || ' > ' || c.name
    FROM inventory.categories c
    JOIN tree t ON c.parent_id = t.category_id
)
SELECT
    t.category_id,
    t.code,
    t.name,
    t.depth,
    t.path,
    count(DISTINCT m.medicine_id)                      AS medicines,
    coalesce(sum(st.qty_on_hand), 0)                   AS units_on_hand,
    round(coalesce(sum(st.stock_value), 0), 2)         AS stock_value,
    round(coalesce(rev.revenue, 0), 2)                 AS revenue_365,
    CASE WHEN t.depth = 1 THEN 'top' ELSE 'child' END  AS level_kind
FROM tree t
LEFT JOIN inventory.medicines m ON m.category_id = t.category_id
LEFT JOIN LATERAL (
    SELECT sum(b.qty_on_hand) AS qty_on_hand,
           sum(b.qty_on_hand * b.cost_price) AS stock_value
    FROM inventory.batches b
    WHERE b.medicine_id = m.medicine_id AND b.qty_on_hand > 0
) st ON true
LEFT JOIN LATERAL (
    SELECT sum(si.line_total) AS revenue
    FROM sales.sale_items si
    JOIN sales.sales s ON s.sale_id = si.sale_id AND s.sale_date = si.sale_date
    WHERE si.medicine_id = m.medicine_id
      AND s.sale_date >= CURRENT_DATE - 365
      AND s.status <> 'void'
) rev ON true
GROUP BY t.category_id, t.code, t.name, t.depth, t.path, rev.revenue
ORDER BY t.path;

COMMENT ON VIEW reports.v_category_tree IS
    'Recursive category hierarchy with depth, path, stock value and 365-day revenue.';
