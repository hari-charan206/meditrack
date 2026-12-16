-- 820_seed_master_data.sql
-- Branches, units, category tree, manufacturers, molecule names, storage
-- locations and alert rules.

\set ON_ERROR_STOP on

INSERT INTO inventory.branches (code, name, address, phone, gstin) VALUES
    ('MTR-01', 'Main Street Pharmacy', '12 Main Street, Bengaluru 560001', '+91 80 4123 0001', '29ABCDE1234F1Z5'),
    ('MTR-02', 'Whitefield Branch',    '88 ITPL Road, Bengaluru 560066',  '+91 80 4123 0002', '29ABCDE1234F2Z4'),
    ('MTR-03', 'Jayanagar Branch',     '4th Block, Jayanagar, Bengaluru 560041', '+91 80 4123 0003', '29ABCDE1234F3Z3')
ON CONFLICT (code) DO NOTHING;

INSERT INTO inventory.units (code, name) VALUES
    ('TAB','Tablet'), ('CAP','Capsule'), ('ML','Millilitre'), ('GM','Gram'),
    ('STRIP','Strip'), ('BOX','Box'), ('VIAL','Vial'), ('PCS','Piece')
ON CONFLICT (code) DO NOTHING;

INSERT INTO inventory.categories (code, name, parent_id, description) VALUES
    ('MED','Medicines', NULL, 'All dispensed medicines'),
    ('SUP','Supplements', NULL, 'Vitamins and supplements'),
    ('DEV','Devices', NULL, 'Inhalers, monitors and consumables')
ON CONFLICT (code) DO NOTHING;

INSERT INTO inventory.categories (code, name, parent_id, description)
SELECT v.code, v.name, c.category_id, v.description
FROM (VALUES
    ('ANALG','Analgesics & Antipyretics','MED','Pain and fever'),
    ('ANTIB','Antibiotics','MED','Bacterial infections'),
    ('ANTIH','Antihistamines','MED','Allergy relief'),
    ('GI','Gastrointestinal','MED','Acidity, nausea, digestion'),
    ('CARDIO','Cardiovascular','MED','Blood pressure and heart'),
    ('DIAB','Diabetes Care','MED','Oral and injectable antidiabetics'),
    ('RESP','Respiratory','MED','Asthma and COPD'),
    ('CNS','Central Nervous System','MED','Sedatives, anxiolytics, analgesics'),
    ('VIT','Vitamins','SUP','Vitamin and mineral supplements'),
    ('INHAL','Inhalers','DEV','Metered dose inhalers')
) AS v(code, name, parent_code, description)
JOIN inventory.categories c ON c.code = v.parent_code
ON CONFLICT (code) DO NOTHING;

INSERT INTO inventory.manufacturers (name, country) VALUES
    ('Cipla Ltd', 'India'), ('Sun Pharma', 'India'), ('Dr Reddy''s', 'India'),
    ('Torrent Pharma', 'India'), ('Mankind Pharma', 'India'), ('GSK', 'United Kingdom'),
    ('Novo Nordisk', 'Denmark'), ('USV Pvt Ltd', 'India'), ('Micro Labs', 'India'),
    ('Novartis', 'Switzerland'), ('Sanofi', 'France'), ('FDC Ltd', 'India')
ON CONFLICT (name) DO NOTHING;

INSERT INTO inventory.generic_names (name) VALUES
    ('Paracetamol'), ('Amoxicillin'), ('Azithromycin'), ('Cetirizine'), ('Ibuprofen'),
    ('Diclofenac'), ('Omeprazole'), ('Pantoprazole'), ('Metformin'), ('Amlodipine'),
    ('Insulin Glargine'), ('Salbutamol'), ('Codeine'), ('Alprazolam'), ('Ondansetron'),
    ('Tramadol'), ('Cholecalciferol'), ('Oral Rehydration Salts')
ON CONFLICT (name) DO NOTHING;

INSERT INTO inventory.storage_locations (branch_id, code, name, kind)
SELECT b.branch_id, v.code, v.name, v.kind
FROM inventory.branches b
CROSS JOIN (VALUES
    ('A1','Rack A - Analgesics','shelf'),
    ('A2','Rack B - Antibiotics','shelf'),
    ('C1','Counter 1','counter'),
    ('FR1','Refrigerator 1','fridge'),
    ('Q1','Quarantine','quarantine'),
    ('RT1','Returns','returns')
) AS v(code, name, kind)
ON CONFLICT (branch_id, code) DO NOTHING;

INSERT INTO inventory.alert_rules (rule_key, name, severity, threshold_days, threshold_qty,
                                   notify_roles, notify_email, notify_sms) VALUES
    ('near_expiry', 'Near expiry', 'warning', 30, NULL, ARRAY['Pharmacist','Store Manager'], true, false),
    ('expired',     'Expired stock', 'critical', 0, NULL, ARRAY['Store Manager'], true, true),
    ('low_stock',   'Low stock', 'warning', NULL, 0, ARRAY['Store Manager','Procurement Officer'], false, false),
    ('pending_approval', 'Pending approval', 'info', NULL, NULL, ARRAY['Store Manager'], false, false)
ON CONFLICT (rule_key) DO NOTHING;
