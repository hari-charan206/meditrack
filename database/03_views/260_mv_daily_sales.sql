-- 260_mv_daily_sales.sql
-- Materialized view: one row per branch per day with revenue, margin, bill count.
-- Refreshed CONCURRENTLY by 07_scheduled_jobs/730 (a unique index exists in
-- 120_indexes.sql, which CONCURRENTLY requires).

\set ON_ERROR_STOP on

CREATE MATERIALIZED VIEW IF NOT EXISTS sales.mv_daily_sales AS
SELECT
    s.branch_id,
    s.sale_date,
    count(DISTINCT s.sale_id)                AS bills,
    count(si.sale_item_id)                   AS lines,
    sum(si.qty)                              AS units,
    round(sum(si.line_total), 2)             AS revenue,
    round(sum(si.qty * si.cost_price), 2)    AS cost,
    round(sum(si.line_total) - sum(si.qty * si.cost_price), 2) AS margin,
    round(sum(s.discount_total), 2)          AS discount_given,
    round(AVG(s.total), 2)                   AS avg_bill_value
FROM sales.sales s
LEFT JOIN sales.sale_items si
       ON si.sale_id = s.sale_id AND si.sale_date = s.sale_date
WHERE s.status <> 'void'
GROUP BY s.branch_id, s.sale_date
WITH NO DATA;

CREATE UNIQUE INDEX IF NOT EXISTS mv_daily_sales_key
    ON sales.mv_daily_sales (branch_id, sale_date);

COMMENT ON MATERIALIZED VIEW sales.mv_daily_sales IS
    'Daily sales and margin per branch; refreshed CONCURRENTLY by job 730.';
