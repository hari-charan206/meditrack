-- 930_fefo_compliance_audit.sql
-- Retrospective check: did any sale take a later-expiring batch while an
-- earlier-expiring one still had stock?
--
-- The ledger makes this reconstructable: for each sale line, the stock of every
-- other batch of the same medicine at that moment is its cumulative ledger
-- movement up to that timestamp. A sale is non-compliant when such a batch
-- existed with an earlier expiry.

\set ON_ERROR_STOP on

CREATE OR REPLACE VIEW reports.v_fefo_compliance AS
SELECT
    s.sale_id,
    s.sale_date,
    s.invoice_no,
    s.branch_id,
    si.sale_item_id,
    m.sku,
    m.name AS medicine_name,
    sold.batch_no        AS sold_batch,
    sold.expiry_date     AS sold_expiry,
    si.qty               AS qty_sold,
    skipped.batch_no     AS skipped_batch,
    skipped.expiry_date  AS skipped_expiry,
    skipped.stock_then   AS skipped_stock_at_sale,
    (skipped.expiry_date < sold.expiry_date) AS earlier_batch_skipped
FROM sales.sale_items si
JOIN sales.sales s ON s.sale_id = si.sale_id AND s.sale_date = si.sale_date
JOIN inventory.medicines m ON m.medicine_id = si.medicine_id
JOIN inventory.batches sold ON sold.batch_id = si.batch_id
LEFT JOIN LATERAL (
    SELECT b.batch_no, b.expiry_date,
           coalesce(sum(l.qty_change), 0) AS stock_then
    FROM inventory.batches b
    LEFT JOIN inventory.stock_ledger l ON l.batch_id = b.batch_id AND l.created_at <= s.created_at
    WHERE b.medicine_id = si.medicine_id
      AND b.branch_id = s.branch_id
      AND b.batch_id <> si.batch_id
      AND b.expiry_date < sold.expiry_date
      AND b.expiry_date >= s.sale_date
    GROUP BY b.batch_id, b.batch_no, b.expiry_date
    HAVING coalesce(sum(l.qty_change), 0) > 0
    ORDER BY b.expiry_date
    LIMIT 1
) skipped ON true
WHERE s.status <> 'void';

COMMENT ON VIEW reports.v_fefo_compliance IS
    'Sale lines where an earlier-expiring batch still had stock and was skipped.';
