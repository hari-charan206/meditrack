-- 430_sp_revoke_permission.sql
-- Revokes an override or a role permission and closes the target's sessions, so
-- a revoked user cannot keep working on an already-issued token.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION auth.sp_revoke_permission(
    p_actor       uuid,
    p_target      uuid,
    p_permission_id bigint DEFAULT NULL,
    p_override_id bigint DEFAULT NULL,
    p_reason      text DEFAULT NULL,
    p_reauth      boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
    v_permission auth.permissions;
    v_sessions   integer;
    v_old        jsonb;
BEGIN
    PERFORM auth.fn_require_permission('permissions', 'edit', NULL, p_actor);

    IF NOT p_reauth THEN
        RAISE EXCEPTION 'Re-authentication is required to revoke access' USING ERRCODE = '42501';
    END IF;
    IF length(btrim(coalesce(p_reason, ''))) < 5 THEN
        RAISE EXCEPTION 'A reason of at least 5 characters is required' USING ERRCODE = '22023';
    END IF;
    IF p_permission_id IS NULL AND p_override_id IS NULL THEN
        RAISE EXCEPTION 'Specify a permission or an override to revoke' USING ERRCODE = '22023';
    END IF;

    IF p_override_id IS NOT NULL THEN
        SELECT jsonb_build_object('effect', o.effect, 'permission_id', o.permission_id)
        INTO v_old
        FROM auth.user_permission_overrides o
        WHERE o.override_id = p_override_id AND o.user_id = p_target;

        IF v_old IS NULL THEN
            RAISE EXCEPTION 'Override % does not belong to user %', p_override_id, p_target USING ERRCODE = '23503';
        END IF;

        DELETE FROM auth.user_permission_overrides o WHERE o.override_id = p_override_id;
    ELSE
        SELECT * INTO v_permission FROM auth.permissions p WHERE p.permission_id = p_permission_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Unknown permission %', p_permission_id USING ERRCODE = '23503';
        END IF;
        v_old := jsonb_build_object('permission_id', p_permission_id);
    END IF;

    UPDATE auth.sessions s SET revoked_at = now(), revoked_reason = p_reason
     WHERE s.user_id = p_target AND s.revoked_at IS NULL;
    GET DIAGNOSTICS v_sessions = ROW_COUNT;

    INSERT INTO audit.permission_change_log (target_user_id, actor_id, change_type, resource, action,
                                             old_value, new_value, reason)
    VALUES (p_target, p_actor, 'revoke',
            v_permission.resource, v_permission.action, v_old, NULL, p_reason);

    RETURN jsonb_build_object('status', 'ok', 'sessions_revoked', v_sessions);
END $$;
