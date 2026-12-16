-- 950_supplier_performance_report.sql
-- Supplier scorecard: actual lead time, price trend, order fulfilment accuracy.
-- Uses DISTINCT ON for the latest price and LATERAL for per-supplier aggregates.

\set ON_ERROR_STOP on

CREATE OR REPLACE VIEW reports.v_supplier_performance AS
SELECT
    s.supplier_id,
    s.name AS supplier_name,
    s.lead_time_days AS quoted_lead_time,
    po.orders_placed,
    po.orders_received,
    po.avg_actual_lead_time,
    round(po.avg_actual_lead_time - s.lead_time_days, 1) AS lead_time_variance,
    round(100.0 * po.on_time / NULLIF(po.orders_received, 0), 1) AS on_time_pct,
    round(po.received_value, 2) AS received_value,
    latest.medicine_id AS latest_item,
    latest.price AS latest_price,
    latest.valid_from AS latest_price_from,
    prev.price AS previous_price,
    round(100 * (latest.price - prev.price) / NULLIF(prev.price, 0), 1) AS price_change_pct
FROM inventory.suppliers s
LEFT JOIN LATERAL (
    SELECT
        count(*)                                                   AS orders_placed,
        count(*) FILTER (WHERE po.status IN ('received', 'partially_received')) AS orders_received,
        avg(extract(epoch FROM (grn.received_at - po.created_at)) / 86400.0)::numeric(8,1) AS avg_actual_lead_time,
        count(*) FILTER (WHERE grn.received_at <= po.created_at + (s.lead_time_days || ' days')::interval) AS on_time,
        sum(grn.total_value) AS received_value
    FROM inventory.purchase_orders po
    LEFT JOIN inventory.goods_receipts grn ON grn.po_id = po.po_id
    WHERE po.supplier_id = s.supplier_id
) po ON true
LEFT JOIN LATERAL (
    SELECT DISTINCT ON (sp.medicine_id) sp.medicine_id, sp.price, sp.valid_from
    FROM inventory.supplier_prices sp
    WHERE sp.supplier_id = s.supplier_id
    ORDER BY sp.medicine_id, sp.valid_from DESC
    LIMIT 1
) latest ON true
LEFT JOIN LATERAL (
    SELECT sp.price
    FROM inventory.supplier_prices sp
    WHERE sp.supplier_id = s.supplier_id
      AND sp.medicine_id = latest.medicine_id
      AND sp.valid_from < latest.valid_from
    ORDER BY sp.valid_from DESC
    LIMIT 1
) prev ON true
ORDER BY s.name;

COMMENT ON VIEW reports.v_supplier_performance IS
    'Supplier lead time, on-time percentage and latest price movement.';
