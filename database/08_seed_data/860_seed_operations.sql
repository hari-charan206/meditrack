-- 860_seed_operations.sql
-- Operational documents so the procurement and prescription data behind the
-- remaining screens has real rows: purchase orders, goods receipts and the
-- prescriptions Billing checks controlled medicines against.
--
-- Every statement is keyed on a natural document number and guarded with
-- NOT EXISTS, so the file can be re-run without duplicating history.
-- Dates are relative to CURRENT_DATE to keep the demo looking live.

\set ON_ERROR_STOP on

-- ---------------------------------------------------------------- purchase orders
INSERT INTO inventory.purchase_orders
    (po_no, supplier_id, branch_id, status, total_value, requested_by, approved_by,
     expected_at, notes, created_at, approved_at)
SELECT v.po_no, s.supplier_id, b.branch_id, v.status::inventory.po_status, v.total,
       req.user_id,
       appr.user_id,
       CURRENT_DATE + v.expected_in,
       v.notes,
       now() - (v.days_ago || ' days')::interval,
       CASE WHEN v.status <> 'draft' AND v.status <> 'pending_approval'
            THEN now() - ((v.days_ago - 1) || ' days')::interval END
FROM (VALUES
    ('PO/MTR-01/2026/000001', 'SUP-CIPLA',   'received',         18750.00, 'procurement', 'admin', -6, 12, 'Monthly replenishment of analgesics and antibiotics'),
    ('PO/MTR-01/2026/000002', 'SUP-SUN',     'partially_received', 9800.00, 'store',       'admin',  -2,  9, 'Top-up for GI and diabetes lines'),
    ('PO/MTR-01/2026/000003', 'SUP-MEDPLUS', 'approved',          6200.00, 'procurement', 'admin',   3,  6, 'Respiratory and vitamin stock for the winter rush'),
    ('PO/MTR-01/2026/000004', 'SUP-CIPLA',   'pending_approval', 14200.00, 'procurement', NULL,        5,  2, 'Schedule H antibiotics, awaiting manager approval'),
    ('PO/MTR-01/2026/000005', 'SUP-SUN',     'cancelled',         3400.00, 'store',       'admin',  -1, 15, 'Cancelled: supplier could not confirm the cold-chain batch')
) AS v(po_no, supplier_code, status, total, requested, approved, expected_in, days_ago, notes)
JOIN inventory.suppliers s ON s.code = v.supplier_code
JOIN inventory.branches b ON b.code = 'MTR-01'
JOIN auth.users req ON req.username = v.requested
LEFT JOIN auth.users appr ON appr.username = v.approved
WHERE NOT EXISTS (SELECT 1 FROM inventory.purchase_orders po WHERE po.po_no = v.po_no);

INSERT INTO inventory.purchase_order_items (po_id, medicine_id, qty_ordered, qty_received, unit_cost)
SELECT po.po_id, m.medicine_id, v.qty, v.received, v.cost
FROM (VALUES
    ('PO/MTR-01/2026/000001', 'M001', 600, 600,  9.50),
    ('PO/MTR-01/2026/000001', 'M004', 200, 200, 92.00),
    ('PO/MTR-01/2026/000001', 'M005', 300, 300,  4.20),
    ('PO/MTR-01/2026/000002', 'M008', 350, 200, 18.00),
    ('PO/MTR-01/2026/000002', 'M009', 250, 250, 12.40),
    ('PO/MTR-01/2026/000003', 'M004',  60,   0, 96.00),
    ('PO/MTR-01/2026/000003', 'M009', 200,   0, 13.20),
    ('PO/MTR-01/2026/000004', 'M004', 300,   0, 61.00),
    ('PO/MTR-01/2026/000004', 'M008', 250,   0, 27.50),
    ('PO/MTR-01/2026/000005', 'M001',  40,   0, 85.00)
) AS v(po_no, sku, qty, received, cost)
JOIN inventory.purchase_orders po ON po.po_no = v.po_no
JOIN inventory.medicines m ON m.sku = v.sku
WHERE NOT EXISTS (
    SELECT 1 FROM inventory.purchase_order_items i
     WHERE i.po_id = po.po_id AND i.medicine_id = m.medicine_id
);

-- ---------------------------------------------------------------- goods receipts
INSERT INTO inventory.goods_receipts
    (grn_no, po_id, supplier_id, branch_id, supplier_invoice_no, supplier_invoice_date,
     received_by, received_at, total_value, notes)
SELECT v.grn_no, po.po_id, po.supplier_id, po.branch_id, v.invoice_no,
       CURRENT_DATE - v.days_ago, store.user_id,
       now() - (v.days_ago || ' days')::interval, v.total, v.notes
FROM (VALUES
    ('GRN/MTR-01/2026/000001', 'PO/MTR-01/2026/000001', 'CIP/INV/88231', 11, 18750.00, 'Full delivery; cold-chain box intact'),
    ('GRN/MTR-01/2026/000002', 'PO/MTR-01/2026/000002', 'SUN/INV/45019',  8,  7840.00, 'Partial delivery: Omez 20 short by 150 strips')
) AS v(grn_no, po_no, invoice_no, days_ago, total, notes)
JOIN inventory.purchase_orders po ON po.po_no = v.po_no
JOIN auth.users store ON store.username = 'store'
WHERE NOT EXISTS (SELECT 1 FROM inventory.goods_receipts g WHERE g.grn_no = v.grn_no);

INSERT INTO inventory.goods_receipt_items
    (grn_id, po_item_id, medicine_id, batch_id, batch_no, mfg_date, expiry_date,
     qty, cost_price, mrp)
SELECT g.grn_id, poi.po_item_id, b.medicine_id, b.batch_id, b.batch_no, b.mfg_date,
       b.expiry_date, v.qty, poi.unit_cost, b.mrp
FROM (VALUES
    ('GRN/MTR-01/2026/000001', 'D650-B', 600),
    ('GRN/MTR-01/2026/000001', 'AZ-02',  200),
    ('GRN/MTR-01/2026/000001', 'CZ-01',  300),
    ('GRN/MTR-01/2026/000002', 'OM-02',  200),
    ('GRN/MTR-01/2026/000002', 'PN-02',  250)
) AS v(grn_no, batch_no, qty)
JOIN inventory.goods_receipts g ON g.grn_no = v.grn_no
JOIN inventory.batches b ON b.batch_no = v.batch_no AND b.branch_id = g.branch_id
JOIN inventory.purchase_order_items poi
     ON poi.po_id = g.po_id AND poi.medicine_id = b.medicine_id
WHERE NOT EXISTS (
    SELECT 1 FROM inventory.goods_receipt_items i
     WHERE i.grn_id = g.grn_id AND i.batch_id = b.batch_id
);

-- ---------------------------------------------------------------- prescriptions
INSERT INTO sales.prescriptions
    (rx_no, customer_id, doctor_id, branch_id, status, diagnosis, notes, issued_on,
     valid_until, verified_by, verified_at, created_by, created_at)
SELECT v.rx_no, c.customer_id, d.doctor_id, b.branch_id, v.status::sales.prescription_status,
       v.diagnosis, v.notes, CURRENT_DATE - v.days_ago, CURRENT_DATE - v.days_ago + 30,
       CASE WHEN v.status <> 'pending' THEN pharm.user_id END,
       CASE WHEN v.status <> 'pending' THEN now() - ((v.days_ago - 1) || ' days')::interval END,
       pharm.user_id,
       now() - (v.days_ago || ' days')::interval
FROM (VALUES
    ('RX/2026/00001', 'Rahul Verma', 'Dr. Ananya Sharma', 'verified',  'Acute pharyngitis',        'Patient reports sore throat for three days', 4, NULL),
    ('RX/2026/00002', 'Priya Nair',  'Dr. Mohan Rao',     'dispensed', 'Type 2 diabetes follow-up', 'Continue metformin; review HbA1c in 3 months', 2, 'Verified and dispensed at the counter'),
    ('RX/2026/00003', 'Imran Khan',  'Dr. Ananya Sharma', 'pending',   'Suspected viral fever',    'Awaiting pharmacist verification',            1, NULL),
    ('RX/2026/00004', 'Sunita Devi', 'Dr. Mohan Rao',     'rejected',  'Chronic knee pain',        'Rejected: Schedule H1 item without valid prescriber stamp', 6, 'Rejected during verification')
) AS v(rx_no, customer, doctor, status, diagnosis, notes, days_ago, extra)
JOIN sales.customers c ON c.name = v.customer
JOIN sales.doctors d ON d.name = v.doctor
JOIN inventory.branches b ON b.code = 'MTR-01'
JOIN auth.users pharm ON pharm.username = 'pharmacist'
WHERE NOT EXISTS (SELECT 1 FROM sales.prescriptions rx WHERE rx.rx_no = v.rx_no);

INSERT INTO sales.prescription_items
    (prescription_id, medicine_id, qty, dosage, duration_days, is_substituted)
SELECT rx.prescription_id, m.medicine_id, v.qty, v.dosage, v.days, false
FROM (VALUES
    ('RX/2026/00001', 'M004', 10, '1 tablet once a day after food',    5),
    ('RX/2026/00001', 'M001', 15, '1 tablet every 6 hours if fever',   3),
    ('RX/2026/00002', 'M009', 30, '1 tablet before breakfast',         30),
    ('RX/2026/00002', 'M008', 30, '1 capsule at night',                30),
    ('RX/2026/00003', 'M001', 10, '1 tablet every 6 hours',             3),
    ('RX/2026/00003', 'M005', 10, '1 tablet at night if sneezing',      3),
    ('RX/2026/00004', 'M004', 10, '1 tablet once a day',                5)
) AS v(rx_no, sku, qty, dosage, days)
JOIN sales.prescriptions rx ON rx.rx_no = v.rx_no
JOIN inventory.medicines m ON m.sku = v.sku
WHERE NOT EXISTS (
    SELECT 1 FROM sales.prescription_items i
     WHERE i.prescription_id = rx.prescription_id AND i.medicine_id = m.medicine_id
);
