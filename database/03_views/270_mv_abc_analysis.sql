-- 270_mv_abc_analysis.sql
-- ABC classification by revenue contribution: A items are the ~70% of revenue
-- that must never run out, C items are candidates for de-listing or reduced
-- stock. Uses SUM() OVER for the running share and NTILE for a second cut.

\set ON_ERROR_STOP on

CREATE MATERIALIZED VIEW IF NOT EXISTS sales.mv_abc_analysis AS
WITH revenue AS (
    SELECT
        si.medicine_id,
        s.branch_id,
        sum(si.qty)                                       AS units_sold,
        sum(si.line_total)                                AS revenue,
        sum(si.line_total - si.qty * si.cost_price)       AS margin
    FROM sales.sale_items si
    JOIN sales.sales s ON s.sale_id = si.sale_id AND s.sale_date = si.sale_date
    WHERE s.status <> 'void'
      AND s.sale_date >= CURRENT_DATE - 365
    GROUP BY si.medicine_id, s.branch_id
),
ranked AS (
    SELECT
        r.*,
        row_number() OVER (ORDER BY r.revenue DESC)      AS rank_by_revenue,
        sum(r.revenue) OVER (ORDER BY r.revenue DESC
                             ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS cumulative_revenue,
        sum(r.revenue) OVER ()                           AS total_revenue,
        NTILE(3) OVER (ORDER BY r.revenue DESC)          AS revenue_tercile
    FROM revenue r
)
SELECT
    medicine_id,
    branch_id,
    units_sold,
    round(revenue, 2)  AS revenue,
    round(margin, 2)   AS margin,
    rank_by_revenue,
    round(100 * cumulative_revenue / NULLIF(total_revenue, 0), 2) AS cumulative_pct,
    CASE
        WHEN cumulative_revenue / NULLIF(total_revenue, 0) <= 0.70 THEN 'A'
        WHEN cumulative_revenue / NULLIF(total_revenue, 0) <= 0.90 THEN 'B'
        ELSE 'C'
    END AS abc_class,
    revenue_tercile
FROM ranked
WITH NO DATA;

CREATE UNIQUE INDEX IF NOT EXISTS mv_abc_key
    ON sales.mv_abc_analysis (medicine_id, branch_id);

COMMENT ON MATERIALIZED VIEW sales.mv_abc_analysis IS
    'ABC class per medicine and branch from 365 days of revenue.';
