-- 830_seed_medicines_batches.sql
-- Suppliers, the five-medicine demo catalogue and opening batches.
--
-- The demo stock is deliberately small and every medicine carries several
-- batches with different expiry dates: one already expired, a couple close to
-- expiry, and long-dated ones. That makes FEFO visible and testable — the
-- earliest sellable batch is always consumed first and expired stock is never
-- sold, even though it is physically on hand.
--
-- Opening stock enters through the ledger (510), never by writing qty_on_hand,
-- so the movement history is complete from day one.

\set ON_ERROR_STOP on

INSERT INTO inventory.suppliers (code, name, contact_person, phone, email, gstin, lead_time_days) VALUES
    ('SUP-CIPLA', 'Cipla Distributors', 'Ravi Menon', '+91 98450 11111', 'orders@cipla-dist.example', '29AAACC1111A1Z1', 5),
    ('SUP-SUN',   'Sun Pharma Wholesale', 'Neha Rao', '+91 98450 22222', 'sales@sun-wholesale.example', '29AAACC2222A1Z2', 7),
    ('SUP-MEDPLUS','MedPlus Supply Co', 'Arun Kumar', '+91 98450 33333', 'supply@medplus.example', '29AAACC3333A1Z3', 3)
ON CONFLICT (code) DO NOTHING;

-- MRP is the label price for one unit and belongs to the medicine: every batch
-- of that medicine inherits it, whatever the quantity or supplier.
INSERT INTO inventory.medicines (sku, barcode, name, generic_id, category_id, manufacturer_id,
                                 strength, dosage_form, schedule, base_unit_id, units_per_pack,
                                 reorder_point, reorder_qty, gst_rate, mrp, hsn_code, storage_notes)
SELECT v.sku, v.barcode, v.name, g.generic_id, c.category_id, mf.manufacturer_id,
       v.strength, v.form, v.schedule::inventory.drug_schedule, u.unit_id, v.pack,
       v.reorder_point, v.reorder_qty, v.gst, v.mrp, v.hsn, v.notes
FROM (VALUES
    ('M001','8901000000011','Dolo 650',      'Paracetamol', 'ANALG','Cipla Ltd',   '650 mg','Tablet','none','TAB',15,120,600,12,24.00,'3004','Store below 30C'),
    ('M004','8901000000042','Azithral 500',  'Azithromycin','ANTIB','Cipla Ltd',   '500 mg','Tablet','H',   'TAB', 5, 60,300,12,128.00,'3004',NULL),
    ('M005','8901000000059','Cetzine',       'Cetirizine',  'ANTIH','Dr Reddy''s', '10 mg', 'Tablet','none','TAB',10, 90,400,12,24.00,'3004',NULL),
    ('M008','8901000000080','Omez 20',       'Omeprazole',  'GI',  'Dr Reddy''s', '20 mg', 'Capsule','none','CAP',15, 70,350,12,26.00,'3004','Before breakfast'),
    ('M009','8901000000097','Pan 40',        'Pantoprazole','GI',  'Sun Pharma',  '40 mg', 'Tablet','none','TAB',15, 70,350,12,34.00,'3004',NULL)
) AS v(sku, barcode, name, generic, category, mfr, strength, form, schedule, unit, pack,
       reorder_point, reorder_qty, gst, mrp, hsn, notes)
JOIN inventory.generic_names g ON g.name = v.generic
JOIN inventory.categories c ON c.code = v.category
JOIN inventory.manufacturers mf ON mf.name = v.mfr
JOIN inventory.units u ON u.code = v.unit
ON CONFLICT (sku) DO NOTHING;

INSERT INTO inventory.supplier_prices (supplier_id, medicine_id, price)
SELECT s.supplier_id, m.medicine_id, round(v.price, 2)
FROM (VALUES
    ('M001', 12.40), ('M004', 92.00), ('M005', 12.00), ('M008', 15.00), ('M009', 19.00)
) AS v(sku, price)
JOIN inventory.medicines m ON m.sku = v.sku
JOIN inventory.suppliers s ON s.code = 'SUP-CIPLA'
ON CONFLICT (supplier_id, medicine_id) WHERE valid_to IS NULL DO NOTHING;

-- ---------------------------------------------------------------------------
-- Opening batches and stock — three batches for Dolo 650 (one expired), two
-- for each of the others, all with different expiry dates.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    r record;
    v_batch_id bigint;
    v_branch_id bigint := (SELECT branch_id FROM inventory.branches WHERE code = 'MTR-01');
    v_supplier bigint := (SELECT supplier_id FROM inventory.suppliers WHERE code = 'SUP-CIPLA');
    v_location bigint := (SELECT location_id FROM inventory.storage_locations
                          WHERE branch_id = v_branch_id AND code = 'A1');
BEGIN
    FOR r IN
        SELECT * FROM (VALUES
            -- sku,    batch_no, mfg_days_ago, expiry_in_days, qty,  cost,   mrp
            ('M001', 'D650-A', 300,   20,  40, 12.40,  24.00),  -- next to expire
            ('M001', 'D650-B', 200,  240, 150, 12.40,  24.00),
            ('M001', 'D650-C', 400,  -10,  60, 11.80,  24.00),  -- already expired
            ('M004', 'AZ-01',  200,   90,  30, 61.00, 128.00),
            ('M004', 'AZ-02',   60,  400,  80, 62.50, 128.00),
            ('M005', 'CZ-01',  250,   35,  25, 12.00,  24.00),
            ('M005', 'CZ-02',   30,  300, 100, 12.00,  24.00),
            ('M008', 'OM-01',  260,   14,  15, 15.00,  26.00),  -- nearest expiry
            ('M008', 'OM-02',   90,  200,  60, 15.20,  26.00),
            ('M009', 'PN-01',  150,  120,  20, 19.00,  34.00),
            ('M009', 'PN-02',   40,  420,  50, 19.50,  34.00)
        ) AS x(sku, batch_no, mfg_ago, expiry_in, qty, cost, mrp)
    LOOP
        INSERT INTO inventory.batches (medicine_id, branch_id, location_id, supplier_id, batch_no,
                                       mfg_date, expiry_date, qty_on_hand, qty_received,
                                       cost_price, mrp, status, created_by)
        SELECT m.medicine_id, v_branch_id, v_location, v_supplier, r.batch_no,
               CURRENT_DATE - r.mfg_ago, CURRENT_DATE + r.expiry_in, 0, 0,
               r.cost, r.mrp, 'active', NULL
        FROM inventory.medicines m WHERE m.sku = r.sku
        ON CONFLICT (medicine_id, branch_id, batch_no, expiry_date) DO NOTHING;

        SELECT b.batch_id INTO v_batch_id
        FROM inventory.batches b
        JOIN inventory.medicines m ON m.medicine_id = b.medicine_id
        WHERE m.sku = r.sku AND b.branch_id = v_branch_id
          AND b.batch_no = r.batch_no AND b.expiry_date = CURRENT_DATE + r.expiry_in;

        -- Only post opening stock once.
        IF v_batch_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM inventory.stock_ledger l WHERE l.batch_id = v_batch_id) THEN
            INSERT INTO inventory.stock_ledger (batch_id, medicine_id, branch_id, movement_type,
                                                qty_change, unit_cost, reference_type, notes)
            SELECT b.batch_id, b.medicine_id, b.branch_id, 'receipt',
                   r.qty, b.cost_price, 'seed', 'Opening stock'
            FROM inventory.batches b WHERE b.batch_id = v_batch_id;
        END IF;
    END LOOP;
END $$;

-- A little stock in the second branch so branch scope is visible.
INSERT INTO inventory.batches (medicine_id, branch_id, supplier_id, batch_no, mfg_date, expiry_date,
                               qty_on_hand, qty_received, cost_price, mrp, status)
SELECT m.medicine_id, b.branch_id, (SELECT supplier_id FROM inventory.suppliers WHERE code = 'SUP-SUN'),
       m.sku || '-B2', CURRENT_DATE - 120, CURRENT_DATE + 300, 0, 0,
       round(m.mrp * 0.6, 2), m.mrp, 'active'
FROM inventory.medicines m
JOIN inventory.branches b ON b.code = 'MTR-02'
WHERE m.sku IN ('M001', 'M005', 'M008', 'M009')
ON CONFLICT (medicine_id, branch_id, batch_no, expiry_date) DO NOTHING;

DO $$
DECLARE r record;
BEGIN
    FOR r IN
        SELECT b.batch_id, b.medicine_id, b.branch_id
        FROM inventory.batches b
        JOIN inventory.branches br ON br.branch_id = b.branch_id AND br.code = 'MTR-02'
        WHERE NOT EXISTS (SELECT 1 FROM inventory.stock_ledger l WHERE l.batch_id = b.batch_id)
    LOOP
        INSERT INTO inventory.stock_ledger (batch_id, medicine_id, branch_id, movement_type,
                                            qty_change, unit_cost, reference_type, notes)
        SELECT b.batch_id, b.medicine_id, b.branch_id, 'receipt', 150, b.cost_price, 'seed', 'Opening stock'
        FROM inventory.batches b WHERE b.batch_id = r.batch_id;
    END LOOP;
END $$;

-- Safety net for builds that predate the medicines.mrp column.
UPDATE inventory.medicines m
   SET mrp = coalesce((SELECT max(b.mrp) FROM inventory.batches b WHERE b.medicine_id = m.medicine_id), 0)
 WHERE m.mrp = 0;
