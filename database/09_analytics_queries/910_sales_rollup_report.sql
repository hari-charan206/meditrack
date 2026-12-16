-- 910_sales_rollup_report.sql
-- ROLLUP and CUBE over branch, category and month. Subtotals are produced by the
-- database, not by summing in JavaScript, and a NULL branch/category row is a
-- subtotal (GROUPING() tells them apart).

\set ON_ERROR_STOP on

CREATE SCHEMA IF NOT EXISTS reports;
GRANT USAGE ON SCHEMA reports TO meditrack_app, meditrack_readonly, meditrack_admin;

CREATE OR REPLACE VIEW reports.v_sales_rollup AS
SELECT
    br.code      AS branch_code,
    c.name       AS category_name,
    date_trunc('month', s.sale_date)::date AS month_start,
    grouping(br.code)  AS branch_is_subtotal,
    grouping(c.name)   AS category_is_subtotal,
    grouping(date_trunc('month', s.sale_date)) AS month_is_subtotal,
    count(DISTINCT s.sale_id)          AS bills,
    sum(si.qty)                        AS units,
    round(sum(si.line_total), 2)       AS revenue,
    round(sum(si.qty * si.cost_price), 2) AS cost,
    round(sum(si.line_total) - sum(si.qty * si.cost_price), 2) AS margin,
    round(100 * (sum(si.line_total) - sum(si.qty * si.cost_price))
          / NULLIF(sum(si.line_total), 0), 2) AS margin_pct
FROM sales.sales s
JOIN sales.sale_items si ON si.sale_id = s.sale_id AND si.sale_date = s.sale_date
JOIN inventory.medicines m ON m.medicine_id = si.medicine_id
LEFT JOIN inventory.categories c ON c.category_id = m.category_id
JOIN inventory.branches br ON br.branch_id = s.branch_id
WHERE s.status <> 'void'
GROUP BY ROLLUP (br.code, c.name, date_trunc('month', s.sale_date))
ORDER BY br.code NULLS LAST, c.name NULLS LAST, month_start NULLS LAST;

COMMENT ON VIEW reports.v_sales_rollup IS
    'Sales by branch, category and month with ROLLUP subtotals (GROUPING flags mark subtotal rows).';
