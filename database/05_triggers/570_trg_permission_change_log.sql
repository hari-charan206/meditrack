-- 570_trg_permission_change_log.sql
-- Role permission changes are logged even when a DBA edits role_permissions
-- directly. Per-user grants and revokes are logged by procedures 420/430, which
-- also capture the reason and the password re-authentication.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION auth.tg_permission_change_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = auth, audit, public
AS $$
DECLARE
    v_permission auth.permissions;
    v_role       auth.roles;
BEGIN
    IF TG_OP = 'DELETE' THEN
        SELECT * INTO v_permission FROM auth.permissions p WHERE p.permission_id = OLD.permission_id;
        SELECT * INTO v_role FROM auth.roles r WHERE r.role_id = OLD.role_id;

        INSERT INTO audit.permission_change_log (actor_id, change_type, resource, action,
                                                 old_value, new_value, reason)
        VALUES (auth.current_user_id(), 'revoke', v_permission.resource, v_permission.action,
                jsonb_build_object('role', v_role.name, 'permission_id', OLD.permission_id),
                NULL, 'role permission removed');
        RETURN NULL;
    END IF;

    SELECT * INTO v_permission FROM auth.permissions p WHERE p.permission_id = NEW.permission_id;
    SELECT * INTO v_role FROM auth.roles r WHERE r.role_id = NEW.role_id;

    INSERT INTO audit.permission_change_log (actor_id, change_type, resource, action,
                                             old_value, new_value, reason)
    VALUES (auth.current_user_id(), 'grant', v_permission.resource, v_permission.action,
            NULL, jsonb_build_object('role', v_role.name, 'permission_id', NEW.permission_id),
            'role permission granted');
    RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_permission_change_log ON auth.role_permissions;
CREATE TRIGGER trg_permission_change_log
    AFTER INSERT OR DELETE ON auth.role_permissions
    FOR EACH ROW EXECUTE FUNCTION auth.tg_permission_change_log();
