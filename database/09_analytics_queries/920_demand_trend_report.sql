-- 920_demand_trend_report.sql
-- Month-over-month change with LAG and a 3-month moving average with a window
-- frame. Used by the reports screen to explain a trend rather than just show it.

\set ON_ERROR_STOP on

CREATE OR REPLACE VIEW reports.v_demand_trend AS
WITH monthly AS (
    SELECT
        si.medicine_id,
        s.branch_id,
        date_trunc('month', s.sale_date)::date AS month_start,
        sum(si.qty)                      AS units,
        sum(si.line_total)               AS revenue
    FROM sales.sale_items si
    JOIN sales.sales s ON s.sale_id = si.sale_id AND s.sale_date = si.sale_date
    WHERE s.status <> 'void'
    GROUP BY si.medicine_id, s.branch_id, date_trunc('month', s.sale_date)
),
trend AS (
    SELECT
        m.*,
        lag(m.units) OVER (PARTITION BY m.medicine_id, m.branch_id ORDER BY m.month_start) AS prev_units,
        avg(m.units) OVER (PARTITION BY m.medicine_id, m.branch_id
                           ORDER BY m.month_start ROWS BETWEEN 2 PRECEDING AND CURRENT ROW) AS ma3,
        sum(m.units) OVER (PARTITION BY m.medicine_id, m.branch_id) AS total_units,
        row_number() OVER (PARTITION BY m.medicine_id, m.branch_id ORDER BY m.month_start DESC) AS recency
    FROM monthly m
)
SELECT
    t.medicine_id,
    med.sku,
    med.name AS medicine_name,
    t.branch_id,
    t.month_start,
    t.units,
    round(t.revenue, 2) AS revenue,
    t.prev_units,
    round(100 * (t.units - t.prev_units) / NULLIF(t.prev_units, 0), 1) AS mom_change_pct,
    round(t.ma3, 1) AS moving_avg_3m,
    round(100 * t.units / NULLIF(t.total_units, 0), 2) AS pct_of_year,
    t.recency
FROM trend t
JOIN inventory.medicines med ON med.medicine_id = t.medicine_id;

COMMENT ON VIEW reports.v_demand_trend IS
    'Monthly units per medicine and branch with LAG-based change and a 3-month moving average.';
