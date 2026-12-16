-- 870_slim_stock.sql
-- Maintenance script (NOT part of run_all.sql). Rebuilds an EXISTING database
-- into the five-medicine demo: a small catalogue whose stock is several batches
-- per medicine with different expiry dates, so FEFO can be demonstrated and
-- tested (one expired batch, a couple close to expiry, the rest long-dated).
--
--   psql -h 127.0.0.1 -p 5433 -U postgres -d meditrack \
--        -v reset_confirm=yes -f database/maintenance/870_slim_stock.sql
--
-- DESTRUCTIVE. It deletes every sale, prescription, purchase order, goods
-- receipt, transfer, approval, alert and ledger row in the database, because
-- those rows point at batches that are about to be recreated. Users, roles,
-- branches, customers, doctors, suppliers and the medicine catalogue's identity
-- are kept. It runs in one transaction: any failure rolls the whole thing back.
--
-- Medicines are matched by SKU, never by id — ids depend on how the catalogue
-- was seeded.

\set ON_ERROR_STOP on

-- Refuse to run without the explicit flag (psql -v reset_confirm=yes).
\if :{?reset_confirm}
SELECT set_config('app.reset_confirm', :'reset_confirm', false);
\endif

DO $$
BEGIN
    IF coalesce(current_setting('app.reset_confirm', true), '') <> 'yes' THEN
        RAISE EXCEPTION 'Refusing to run: this script deletes all sales, prescriptions, purchase orders, goods receipts, transfers, approvals and stock history. Re-run with -v reset_confirm=yes to confirm.';
    END IF;
END $$;

BEGIN;

-- 1. Clear operational history (partitioned parents cascade to their children).
SET LOCAL session_replication_role = replica;  -- the ledger is immutable by trigger

DELETE FROM sales.sale_items;
DELETE FROM sales.payments;
DELETE FROM sales.sales;
DELETE FROM sales.prescription_items;
DELETE FROM sales.prescriptions;
DELETE FROM inventory.purchase_returns;
DELETE FROM inventory.goods_receipt_items;
DELETE FROM inventory.goods_receipts;
DELETE FROM inventory.purchase_order_items;
DELETE FROM inventory.purchase_orders;
DELETE FROM inventory.stock_adjustments;
DELETE FROM inventory.alerts;
DELETE FROM audit.approval_requests;
DELETE FROM inventory.stock_ledger;
DELETE FROM inventory.batches;

-- 2. Keep five medicines only (matched by SKU), and drop safety rules that
--    point at medicines which are about to disappear.
DELETE FROM sales.drug_interactions
 WHERE medicine_a NOT IN (SELECT medicine_id FROM inventory.medicines
                           WHERE sku IN ('M001','M004','M005','M008','M009'))
    OR medicine_b NOT IN (SELECT medicine_id FROM inventory.medicines
                           WHERE sku IN ('M001','M004','M005','M008','M009'));

-- Rules and prices keyed on medicines that are leaving must go too: with
-- replication triggers disabled during this block, nothing cascades for us.
DELETE FROM sales.contraindications
 WHERE medicine_id NOT IN (SELECT medicine_id FROM inventory.medicines
                            WHERE sku IN ('M001','M004','M005','M008','M009'));

DELETE FROM inventory.supplier_prices
 WHERE medicine_id NOT IN (SELECT medicine_id FROM inventory.medicines
                            WHERE sku IN ('M001','M004','M005','M008','M009'));

DELETE FROM inventory.medicines WHERE sku NOT IN ('M001','M004','M005','M008','M009');

SET LOCAL session_replication_role = origin;

-- Assert the catalogue really is the five-medicine set before rebuilding stock.
DO $$
DECLARE v_count integer;
BEGIN
    SELECT count(*) INTO v_count FROM inventory.medicines;
    IF v_count <> 5 THEN
        RAISE EXCEPTION 'Expected 5 medicines after the reset, found %', v_count;
    END IF;
END $$;

-- 3. Rebuild stock: 11 batches across the 5 medicines, every expiry different.
INSERT INTO inventory.batches (medicine_id, branch_id, batch_no, mfg_date, expiry_date,
                               qty_on_hand, qty_received, cost_price, mrp, status)
SELECT m.medicine_id, b.branch_id, v.batch_no,
       CURRENT_DATE - v.mfg_ago, CURRENT_DATE + v.expiry_in, 0, 0, v.cost, m.mrp, 'active'
FROM (VALUES
    -- sku,    batch_no, mfg_days_ago, expiry_in_days, cost
    ('M001', 'D650-A', 300,   20, 12.40),   -- next to expire
    ('M001', 'D650-B', 200,  240, 12.40),
    ('M001', 'D650-C', 400,  -10, 11.80),   -- already expired
    ('M004', 'AZ-01',  200,   90, 61.00),
    ('M004', 'AZ-02',   60,  400, 62.50),
    ('M005', 'CZ-01',  250,   35, 12.00),
    ('M005', 'CZ-02',   30,  300, 12.00),
    ('M008', 'OM-01',  260,   14, 15.00),   -- nearest expiry
    ('M008', 'OM-02',   90,  200, 15.20),
    ('M009', 'PN-01',  150,  120, 19.00),
    ('M009', 'PN-02',   40,  420, 19.50)
) AS v(sku, batch_no, mfg_ago, expiry_in, cost)
JOIN inventory.medicines m ON m.sku = v.sku
JOIN inventory.branches b ON b.code = 'MTR-01';

-- Stock enters through the ledger: the 510/520 triggers set qty_on_hand.
INSERT INTO inventory.stock_ledger (batch_id, medicine_id, branch_id, movement_type,
                                    qty_change, unit_cost, reference_type, notes)
SELECT b.batch_id, b.medicine_id, b.branch_id, 'receipt',
       CASE b.batch_no
           WHEN 'D650-A' THEN 40 WHEN 'D650-B' THEN 150 WHEN 'D650-C' THEN 60
           WHEN 'AZ-01'  THEN 30 WHEN 'AZ-02'  THEN 80
           WHEN 'CZ-01'  THEN 25 WHEN 'CZ-02'  THEN 100
           WHEN 'OM-01'  THEN 15 WHEN 'OM-02'  THEN 60
           WHEN 'PN-01'  THEN 20 WHEN 'PN-02'  THEN 50
       END,
       b.cost_price, 'seed', 'Opening stock (slim demo)'
  FROM inventory.batches b
 WHERE NOT EXISTS (SELECT 1 FROM inventory.stock_ledger l WHERE l.batch_id = b.batch_id);

COMMIT;

-- Aggregates would otherwise keep showing the pre-reset numbers.
REFRESH MATERIALIZED VIEW sales.mv_daily_sales;
REFRESH MATERIALIZED VIEW sales.mv_abc_analysis;
REFRESH MATERIALIZED VIEW sales.mv_expiry_loss;

-- What the demo now contains, earliest expiry first (FEFO order per medicine).
SELECT m.name, b.batch_no, b.expiry_date, b.qty_on_hand,
       (b.expiry_date - CURRENT_DATE) AS days_to_expiry,
       CASE WHEN b.expiry_date < CURRENT_DATE THEN 'expired — must never be sold' ELSE 'sellable' END AS state
  FROM inventory.batches b
  JOIN inventory.medicines m ON m.medicine_id = b.medicine_id
 ORDER BY m.name, b.expiry_date;
