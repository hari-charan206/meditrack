-- 580_trg_protect_last_admin.sql
-- The system must never end up without an active administrator. This guard sits
-- on the table, so it protects direct SQL as well as the API.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION auth.tg_protect_last_admin()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    v_admin_role bigint;
    v_others     integer;
BEGIN
    SELECT r.role_id INTO v_admin_role FROM auth.roles r WHERE r.name = 'Admin';

    IF v_admin_role IS NULL OR OLD.role_id <> v_admin_role THEN
        RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
    END IF;

    IF TG_OP = 'DELETE'
       OR (TG_OP = 'UPDATE' AND (NOT NEW.is_active OR NEW.role_id <> OLD.role_id)) THEN

        SELECT count(*) INTO v_others
        FROM auth.users u
        WHERE u.user_id <> OLD.user_id
          AND u.is_active
          AND u.role_id = v_admin_role;

        IF v_others = 0 THEN
            RAISE EXCEPTION 'This is the last active Admin: the account cannot be removed, deactivated or demoted'
                USING ERRCODE = '42501',
                      HINT = 'Create another active Admin first.';
        END IF;
    END IF;

    RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;

DROP TRIGGER IF EXISTS trg_protect_last_admin ON auth.users;
CREATE TRIGGER trg_protect_last_admin
    BEFORE UPDATE OF is_active, role_id OR DELETE ON auth.users
    FOR EACH ROW EXECUTE FUNCTION auth.tg_protect_last_admin();
