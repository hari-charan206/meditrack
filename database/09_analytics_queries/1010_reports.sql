-- 1010_reports.sql
-- The five custom reports the Reports screen is built on. Each one is a SQL view
-- over existing tables (batches, stock_ledger, sales, purchase_orders, goods_receipts,
-- stock_adjustments, users), so nothing new is stored and no new tables are created.
--
-- 1. Expiry report - expired batches and batches expiring within a chosen window.
-- 2. Stock movement report - quantity in and out per medicine per branch per month.
-- 3. Sales report - by date, medicine or cashier.
-- 4. Purchase & goods receipt report - by supplier and date range.
-- 5. Expired / written-off loss report - qty and value lost, from adjustments.

CREATE OR REPLACE VIEW reports.v_expiry_report AS
SELECT
    b.batch_id,
    b.batch_no,
    m.sku,
    m.name        AS medicine_name,
    b.branch_id,
    br.code       AS branch_code,
    b.location_id,
    sl.name       AS location_name,
    b.supplier_id,
    s.name        AS supplier_name,
    b.mfg_date,
    b.expiry_date,
    b.qty_on_hand AS qty_remaining,
    b.cost_price,
    b.mrp,
    round(b.qty_on_hand * b.cost_price, 2) AS value_at_cost,
    round(b.qty_on_hand * b.mrp, 2)        AS value_at_mrp,
    (b.expiry_date - CURRENT_DATE)::integer AS days_to_expiry,
    CASE
        WHEN b.expiry_date < CURRENT_DATE THEN 'expired'
        WHEN b.expiry_date <= CURRENT_DATE + interval '30 days' THEN 'expiring_soon'
        ELSE 'healthy'
    END                                       AS expiry_group
FROM inventory.batches b
JOIN inventory.medicines m                                      ON m.medicine_id = b.medicine_id
JOIN inventory.branches  br                                     ON br.branch_id  = b.branch_id
LEFT JOIN inventory.storage_locations sl                        ON sl.location_id = b.location_id
LEFT JOIN inventory.suppliers s                                 ON s.supplier_id = b.supplier_id
LEFT JOIN inventory.categories c                                ON c.category_id = m.category_id
WHERE b.status = 'active'
  AND b.qty_on_hand > 0
  AND b.expiry_date <= CURRENT_DATE + interval '90 days'
ORDER BY b.expiry_date;

CREATE OR REPLACE VIEW reports.v_stock_movement AS
SELECT
    mg.medicine_id,
    m.sku,
    m.name        AS medicine_name,
    mg.branch_id,
    br.code       AS branch_code,
    mg.year,
    mg.month,
    make_date(mg.year, mg.month, 1) AS month_start,
    sum(mg.qty_in)   AS qty_in,
    sum(mg.qty_out)  AS qty_out,
    sum(mg.qty_in) - sum(mg.qty_out) AS net_change,
    round(sum(mg.value_in), 2)  AS value_in,
    round(sum(mg.value_out), 2) AS value_out
FROM (
    SELECT
        sl.medicine_id,
        sl.branch_id,
        sl.created_at,
        EXTRACT(YEAR  FROM sl.created_at)::integer AS year,
        EXTRACT(MONTH FROM sl.created_at)::integer AS month,
        CASE WHEN sl.movement_type IN ('receipt', 'transfer_in', 'return_in', 'count_correction')
             THEN sl.qty_change
             ELSE 0
        END AS qty_in,
        CASE WHEN sl.movement_type IN ('sale', 'transfer_out', 'adjustment', 'write_off', 'return_in', 'return_out')
             THEN -sl.qty_change
             ELSE 0
        END AS qty_out,
        CASE WHEN sl.movement_type IN ('receipt', 'transfer_in', 'return_in', 'count_correction')
             THEN sl.qty_change * sl.unit_cost
             ELSE 0
        END AS value_in,
        CASE WHEN sl.movement_type IN ('sale', 'transfer_out', 'adjustment', 'write_off', 'return_in', 'return_out')
             THEN sl.qty_change * sl.unit_cost
             ELSE 0
        END AS value_out
    FROM inventory.stock_ledger sl
) mg
JOIN inventory.medicines m         ON m.medicine_id = mg.medicine_id
JOIN inventory.branches br          ON br.branch_id  = mg.branch_id
GROUP BY mg.medicine_id, mg.branch_id, mg.year, mg.month, m.sku, m.name, br.code
ORDER BY mg.year DESC, mg.month DESC, m.name;

CREATE OR REPLACE VIEW reports.v_sales_report AS
SELECT
    s.sale_id,
    s.sale_date,
    s.invoice_no,
    s.branch_id,
    br.code       AS branch_code,
    br.name       AS branch_name,
    s.customer_id,
    c.name        AS customer_name,
    c.phone       AS customer_phone,
    c.email       AS customer_email,
    s.cashier_id,
    cu.full_name  AS cashier_name,
    cu.email      AS cashier_email,
    m.medicine_id,
    m.sku,
    m.name        AS medicine_name,
    m.category_id,
    cat.name      AS category_name,
    m.manufacturer_id,
    mfr.name      AS manufacturer_name,
    si.qty        AS qty_sold,
    si.unit_price,
    si.discount_pct,
    si.tax_rate,
    si.line_total AS line_value,
    si.cost_price AS line_cost,
    round(si.line_total - si.qty * si.cost_price, 2) AS line_margin,
    s.subtotal,
    s.discount_total,
    s.tax_total,
    s.round_off,
    s.total       AS bill_value,
    s.payment_status,
    s.created_at  AS recorded_at
FROM sales.sale_items si
JOIN sales.sales s                     ON s.sale_id = si.sale_id AND s.sale_date = si.sale_date
JOIN inventory.medicines m              ON m.medicine_id = si.medicine_id
LEFT JOIN inventory.categories cat      ON cat.category_id = m.category_id
LEFT JOIN inventory.manufacturers mfr    ON mfr.manufacturer_id = m.manufacturer_id
JOIN inventory.branches br              ON br.branch_id = s.branch_id
LEFT JOIN sales.customers c             ON c.customer_id = s.customer_id
    LEFT JOIN auth.users cu                 ON cu.user_id   = s.cashier_id
    LEFT JOIN auth.users cash_user          ON cash_user.user_id = s.cashier_id
WHERE s.status = 'completed'
  AND cash_user.full_name <> ''
ORDER BY s.sale_date DESC, s.sale_id, si.sale_item_id;

CREATE OR REPLACE VIEW reports.v_purchase_grn_report AS
SELECT
    po.po_id,
    po.po_no,
    po.supplier_id,
    sup.name      AS supplier_name,
    sup.code      AS supplier_code,
    po.branch_id,
    br.code       AS branch_code,
    po.status      AS po_status,
    po.requested_by,
    req_user.full_name  AS requested_by_name,
    po.expected_at,
    po.notes      AS po_notes,
    po.total_value AS po_value,
    po.created_at AS po_created_at,
    po.approved_at,
    po.approved_by,
    grn.grn_id,
    grn.grn_no,
    grn.supplier_invoice_no,
    grn.supplier_invoice_date,
    grn.received_by,
    rec_user.full_name  AS received_by_name,
    grn.notes     AS grn_notes,
    grn.total_value AS grn_value,
    grn.received_at
FROM inventory.purchase_orders po
LEFT JOIN inventory.suppliers sup        ON sup.supplier_id = po.supplier_id
JOIN inventory.branches br               ON br.branch_id  = po.branch_id
LEFT JOIN auth.users req                 ON req.user_id  = po.requested_by
LEFT JOIN auth.users req_user            ON req_user.user_id = po.requested_by
LEFT JOIN inventory.goods_receipts grn   ON grn.po_id     = po.po_id
LEFT JOIN auth.users rec                 ON rec.user_id  = grn.received_by
LEFT JOIN auth.users rec_user            ON rec_user.user_id = grn.received_by
ORDER BY po.created_at DESC, po.po_id;

CREATE OR REPLACE VIEW reports.v_adjustment_loss AS
SELECT
    sa.adjustment_id,
    sa.batch_id,
    b.batch_no,
    b.medicine_id,
    m.sku,
    m.name        AS medicine_name,
    b.branch_id,
    br.code       AS branch_code,
    c.name        AS category_name,
    sa.qty_change,
    CASE
        WHEN sa.qty_change < 0 THEN abs(sa.qty_change)
        ELSE sa.qty_change
    END                                               AS qty_lost,
    b.cost_price AS unit_cost,
    round(sa.value_amount, 2)                        AS loss_value_at_cost,
    round(abs(sa.qty_change) * b.mrp, 2)             AS loss_value_at_mrp,
    sa.reason,
    sa.status,
    sa.approval_id,
    sa.created_by,
    auth_created.full_name               AS created_by_name,
    sa.approved_by,
    auth_approved.full_name              AS approved_by_name,
    sa.created_at,
    sa.applied_at,
    (sa.applied_at - sa.created_at)              AS review_days
FROM inventory.stock_adjustments sa
JOIN inventory.batches b                            ON b.batch_id = sa.batch_id
JOIN inventory.medicines m                           ON m.medicine_id = b.medicine_id
JOIN inventory.branches br                           ON br.branch_id  = b.branch_id
LEFT JOIN inventory.categories c                     ON c.category_id = m.category_id
LEFT JOIN auth.users auth_created                    ON auth_created.user_id = sa.created_by
LEFT JOIN auth.users auth_approved                   ON auth_approved.user_id = sa.approved_by
WHERE sa.status = 'approved'
  AND sa.qty_change < 0
ORDER BY sa.created_at DESC;

COMMENT ON VIEW reports.v_expiry_report IS
    'Expired batches and batches expiring within a chosen date window, with quantities and values.';

COMMENT ON VIEW reports.v_stock_movement IS
    'Quantity in and out per medicine per branch per month, from the stock ledger.';

COMMENT ON VIEW reports.v_sales_report IS
    'Every completed sale line, by date, medicine and cashier, with branch and customer context.';

COMMENT ON VIEW reports.v_purchase_grn_report IS
    'Purchase orders and their goods receipts, by supplier and date range.';

COMMENT ON VIEW reports.v_adjustment_loss IS
    'Written-down adjustments (qty and value lost) with batch, category and approver detail.';
