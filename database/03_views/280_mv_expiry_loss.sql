-- 280_mv_expiry_loss.sql
-- Value lost to expiry and write-offs, per branch per month. Loss per batch is
-- priced at cost, not MRP, so the figure is the money actually spent.

\set ON_ERROR_STOP on

CREATE MATERIALIZED VIEW IF NOT EXISTS sales.mv_expiry_loss AS
WITH written_off AS (
    SELECT
        b.branch_id,
        date_trunc('month', l.created_at)::date AS month_start,
        b.medicine_id,
        b.supplier_id,
        abs(l.qty_change)          AS qty,
        abs(l.qty_change) * l.unit_cost AS loss_value
    FROM inventory.stock_ledger l
    JOIN inventory.batches b ON b.batch_id = l.batch_id
    WHERE l.movement_type = 'write_off'
),
expired_still_held AS (
    -- Stock that is expired but not yet written off: a rolling exposure number.
    SELECT
        b.branch_id,
        date_trunc('month', CURRENT_DATE)::date AS month_start,
        b.medicine_id,
        b.supplier_id,
        b.qty_on_hand AS qty,
        b.qty_on_hand * b.cost_price AS loss_value
    FROM inventory.batches b
    WHERE b.expiry_date < CURRENT_DATE
      AND b.qty_on_hand > 0
      AND b.status <> 'written_off'
)
SELECT
    branch_id,
    month_start,
    sum(loss_value)                                                     AS expired_value,
    sum(qty)                                                            AS expired_units,
    count(DISTINCT medicine_id)                                         AS medicines_affected,
    round(sum(loss_value) / NULLIF(sum(sum(loss_value)) OVER (PARTITION BY branch_id), 0) * 100, 2)
                                                                        AS pct_of_branch_loss
FROM (
    SELECT * FROM written_off
    UNION ALL
    SELECT * FROM expired_still_held
) x
GROUP BY branch_id, month_start
WITH NO DATA;

CREATE UNIQUE INDEX IF NOT EXISTS mv_expiry_loss_key
    ON sales.mv_expiry_loss (branch_id, month_start);

COMMENT ON MATERIALIZED VIEW sales.mv_expiry_loss IS
    'Monthly expiry and write-off value at cost, per branch.';
