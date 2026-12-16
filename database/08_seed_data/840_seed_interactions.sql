-- 840_seed_interactions.sql
-- Drug safety data and demo patients with a recorded allergy, plus one
-- prescription so the restricted-drug flow can be demonstrated.

\set ON_ERROR_STOP on

INSERT INTO sales.drug_interactions (medicine_a, medicine_b, severity, description, management)
SELECT LEAST(a.medicine_id, b.medicine_id), GREATEST(a.medicine_id, b.medicine_id),
       v.severity::sales.interaction_severity, v.description, v.management
FROM (VALUES
    ('M008','M009','minor','Two proton-pump inhibitors give no extra benefit','Use one agent only'),
    ('M001','M005','minor','Additive drowsiness possible','Advise against driving'),
    ('M004','M005','minor','Antibiotic paired with a sedating antihistamine','Warn the patient about drowsiness'),
    ('M004','M009','moderate','Macrolide with a proton-pump inhibitor can prolong the QT interval','Review in patients with cardiac risk factors')
) AS v(sku_a, sku_b, severity, description, management)
JOIN inventory.medicines a ON a.sku = v.sku_a
JOIN inventory.medicines b ON b.sku = v.sku_b
ON CONFLICT (medicine_a, medicine_b) DO NOTHING;

INSERT INTO sales.generic_interactions (generic_a, generic_b, severity, description, management)
SELECT LEAST(a.generic_id, b.generic_id), GREATEST(a.generic_id, b.generic_id),
       'major'::sales.interaction_severity, v.description, v.management
FROM (VALUES
    ('Azithromycin','Pantoprazole','Macrolides can prolong the QT interval, worsened by acid suppression','Use with caution in cardiac patients'),
    ('Cetirizine','Omeprazole','Antihistamine with acid suppression may slow clearance','Monitor for drowsiness')
) AS v(gen_a, gen_b, description, management)
JOIN inventory.generic_names a ON a.name = v.gen_a
JOIN inventory.generic_names b ON b.name = v.gen_b
ON CONFLICT (generic_a, generic_b) DO NOTHING;

INSERT INTO sales.contraindications (medicine_id, condition_code, description, severity)
SELECT m.medicine_id, v.condition_code, v.description, v.severity::sales.interaction_severity
FROM (VALUES
    ('M004','qt_prolongation','Risk of QT prolongation','major'),
    ('M009','qt_prolongation','Proton-pump inhibitors may add to QT risk in cardiac patients','moderate')
) AS v(sku, condition_code, description, severity)
JOIN inventory.medicines m ON m.sku = v.sku
WHERE NOT EXISTS (
    SELECT 1 FROM sales.contraindications c
    WHERE c.medicine_id = m.medicine_id AND c.condition_code = v.condition_code
);

INSERT INTO sales.doctors (name, registration_no, qualification, speciality, phone, hospital) VALUES
    ('Dr. Ananya Sharma', 'KMC-45231', 'MBBS, MD', 'General Medicine', '+91 98860 10001', 'City Clinic'),
    ('Dr. Mohan Rao',     'KMC-11876', 'MBBS', 'Paediatrics', '+91 98860 10002', 'Sunrise Hospital')
ON CONFLICT (registration_no) DO NOTHING;

INSERT INTO sales.customers (code, name, phone, date_of_birth, gender, address, branch_id)
SELECT v.code, v.name, v.phone, v.dob::date, v.gender, v.address,
       (SELECT branch_id FROM inventory.branches WHERE code = 'MTR-01')
FROM (VALUES
    ('C001','Rahul Verma','+91 99000 11111','1988-04-12','male','Indiranagar, Bengaluru'),
    ('C002','Priya Nair','+91 99000 22222','1994-09-30','female','Koramangala, Bengaluru'),
    ('C003','Imran Khan','+91 99000 33333','1972-01-05','male','Frazer Town, Bengaluru'),
    ('C004','Sunita Devi','+91 99000 44444','1965-11-21','female','Malleshwaram, Bengaluru')
) AS v(code, name, phone, dob, gender, address)
ON CONFLICT (code) DO NOTHING;

-- One patient is allergic to penicillin, so the safety check has something to catch.
INSERT INTO sales.patient_allergies (customer_id, generic_id, reaction, severity)
SELECT c.customer_id, g.generic_id, 'Rash and swelling after amoxicillin', 'major'
FROM sales.customers c, inventory.generic_names g
WHERE c.code = 'C003' AND g.name = 'Amoxicillin'
  AND NOT EXISTS (
      SELECT 1 FROM sales.patient_allergies pa
      WHERE pa.customer_id = c.customer_id AND pa.generic_id = g.generic_id
  );
