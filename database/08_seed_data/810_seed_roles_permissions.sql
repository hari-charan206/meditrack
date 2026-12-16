-- 810_seed_roles_permissions.sql
-- The five roles of the application, the permission catalogue for the pages
-- that exist, the default matrix, and the default limits / field visibility.
-- Idempotent: re-running it restores the defaults without duplicating rows.

\set ON_ERROR_STOP on

INSERT INTO auth.roles (name, description, is_system) VALUES
    ('Admin',               'System administrator: users, roles, catalogue and audit', true),
    ('Pharmacist',          'Dispenses at the counter and manages stock and batches', true),
    ('Cashier',             'Bills customers within their discount and value limits', true),
    ('Store Manager',       'Owns stock accuracy: batches, adjustments, expiry, receipts', true),
    ('Procurement Officer', 'Suppliers, reorder suggestions and purchase orders', true)
ON CONFLICT (name) DO UPDATE
   SET description = EXCLUDED.description, is_system = EXCLUDED.is_system;

-- Catalogue: six actions on each resource. This list is duplicated in
-- backend/src/config/permissions.config.js and must stay identical.
INSERT INTO auth.permissions (resource, action, label)
SELECT r.resource, a.action, initcap(a.action) || ' ' || replace(r.resource, '_', ' ')
FROM (VALUES
    ('users'), ('permissions'), ('medicines'), ('batches'), ('stock'),
    ('expiry_writeoff'), ('sales'), ('suppliers'), ('purchase_orders'),
    ('goods_receipt'), ('customers'), ('reports'), ('audit_logs')
) AS r(resource)
CROSS JOIN (VALUES ('view'), ('create'), ('edit'), ('delete'), ('approve'), ('export')) AS a(action)
ON CONFLICT (resource, action) DO NOTHING;

-- Default role matrix (V C E D A X). Blank means no access at all.
WITH matrix(role_name, resource, codes) AS (VALUES
    ('Admin','users','VCEDAX'), ('Admin','permissions','VCEDAX'), ('Admin','medicines','VCEDAX'),
    ('Admin','batches','VCEDAX'), ('Admin','stock','VCEDAX'), ('Admin','expiry_writeoff','VCEDAX'),
    ('Admin','sales','VCEDAX'), ('Admin','suppliers','VCEDAX'), ('Admin','purchase_orders','VCEDAX'),
    ('Admin','goods_receipt','VCEDAX'), ('Admin','customers','VCEDAX'),
    ('Admin','reports','VX'), ('Admin','audit_logs','VX'),

    ('Pharmacist','medicines','VCE'), ('Pharmacist','batches','VCE'), ('Pharmacist','stock','VC'),
    ('Pharmacist','expiry_writeoff','VC'), ('Pharmacist','sales','VCE'), ('Pharmacist','suppliers','V'),
    ('Pharmacist','purchase_orders','V'), ('Pharmacist','goods_receipt','V'),
    ('Pharmacist','customers','VCE'), ('Pharmacist','reports','V'),

    ('Cashier','medicines','V'), ('Cashier','batches','V'), ('Cashier','sales','VC'),
    ('Cashier','customers','VC'),

    ('Store Manager','medicines','VCEX'), ('Store Manager','batches','VCEAX'),
    ('Store Manager','stock','VCEAX'), ('Store Manager','expiry_writeoff','VCAX'),
    ('Store Manager','suppliers','VCE'), ('Store Manager','purchase_orders','VC'),
    ('Store Manager','goods_receipt','VCEA'), ('Store Manager','reports','VX'),

    ('Procurement Officer','medicines','V'), ('Procurement Officer','batches','V'),
    ('Procurement Officer','stock','V'), ('Procurement Officer','suppliers','VCEX'),
    ('Procurement Officer','purchase_orders','VCEX'), ('Procurement Officer','goods_receipt','V'),
    ('Procurement Officer','reports','VX')
),
code_map(action, letter) AS (VALUES
    ('view','V'), ('create','C'), ('edit','E'), ('delete','D'), ('approve','A'), ('export','X')
)
INSERT INTO auth.role_permissions (role_id, permission_id, granted_by)
SELECT r.role_id, p.permission_id, NULL
FROM matrix m
JOIN auth.roles r ON r.name = m.role_name
JOIN auth.permissions p ON p.resource = m.resource
JOIN code_map cm ON cm.action = p.action
WHERE position(cm.letter in m.codes) > 0
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Default limits
-- ---------------------------------------------------------------------------
WITH limits(role_name, limit_key, max_value, mode) AS (VALUES
    ('Pharmacist','discount_pct',15,'block'),   ('Pharmacist','writeoff_value',0,'approval'),
    ('Pharmacist','export_rows',5000,'block'),

    ('Cashier','discount_pct',5,'block'),       ('Cashier','export_rows',0,'block'),

    ('Store Manager','discount_pct',0,'block'), ('Store Manager','writeoff_value',10000,'approval'),
    ('Store Manager','po_value',10000,'block'), ('Store Manager','export_rows',20000,'block'),

    ('Procurement Officer','discount_pct',0,'block'), ('Procurement Officer','po_value',25000,'approval'),
    ('Procurement Officer','export_rows',20000,'block')
)
INSERT INTO auth.access_limits (role_id, limit_key, max_value, mode)
SELECT r.role_id, l.limit_key, l.max_value, l.mode::auth.limit_mode
FROM limits l JOIN auth.roles r ON r.name = l.role_name
ON CONFLICT (role_id, limit_key) WHERE role_id IS NOT NULL
DO UPDATE SET max_value = EXCLUDED.max_value, mode = EXCLUDED.mode;

-- ---------------------------------------------------------------------------
-- Field visibility
-- ---------------------------------------------------------------------------
WITH visibility(role_name, field_key, mode) AS (VALUES
    ('Pharmacist','cost_price','hide'),
    ('Cashier','cost_price','hide'),
    ('Cashier','patient_details','mask'),
    ('Store Manager','patient_details','hide'),
    ('Procurement Officer','patient_details','hide')
)
INSERT INTO auth.field_visibility (role_id, field_key, mode)
SELECT r.role_id, v.field_key, v.mode::auth.field_mode
FROM visibility v JOIN auth.roles r ON r.name = v.role_name
ON CONFLICT (role_id, field_key) WHERE role_id IS NOT NULL
DO UPDATE SET mode = EXCLUDED.mode;
