-- 250_v_effective_permissions.sql
-- Every permission a user resolves to, and WHY. This backs the admin
-- "Effective Permissions" screen, which must explain a denial rather than just
-- show a red cross.

\set ON_ERROR_STOP on

CREATE OR REPLACE VIEW auth.v_effective_permissions AS
WITH active_overrides AS (
    SELECT o.user_id, o.permission_id, o.effect
    FROM auth.user_permission_overrides o
    WHERE o.starts_at <= now()
      AND (o.ends_at IS NULL OR o.ends_at > now())
)
SELECT
    u.user_id,
    u.username,
    u.full_name,
    u.is_active,
    r.name AS role_name,
    p.resource,
    p.action,
    CASE
        WHEN NOT u.is_active THEN false
        WHEN d.user_id IS NOT NULL THEN false          -- an explicit deny always wins
        WHEN g.user_id IS NOT NULL THEN true           -- an active user grant
        WHEN rp.permission_id IS NOT NULL THEN true    -- the role holds it
        ELSE false                                     -- not granted is denied
    END AS allowed,
    CASE
        WHEN NOT u.is_active THEN 'account inactive'
        WHEN d.user_id IS NOT NULL THEN 'explicit deny (user override)'
        WHEN g.user_id IS NOT NULL THEN 'granted (user override)'
        WHEN rp.permission_id IS NOT NULL THEN 'granted by role ' || r.name
        ELSE 'not granted'
    END AS source
FROM auth.users u
JOIN auth.roles r ON r.role_id = u.role_id
CROSS JOIN auth.permissions p
LEFT JOIN auth.role_permissions rp
       ON rp.role_id = u.role_id AND rp.permission_id = p.permission_id
LEFT JOIN active_overrides g
       ON g.user_id = u.user_id AND g.permission_id = p.permission_id AND g.effect = 'grant'
LEFT JOIN active_overrides d
       ON d.user_id = u.user_id AND d.permission_id = p.permission_id AND d.effect = 'deny';

COMMENT ON VIEW auth.v_effective_permissions IS
    'Resolved permission per user with the reason it resolved that way (deny > grant > role > default deny).';
