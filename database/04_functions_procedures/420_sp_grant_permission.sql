-- 420_sp_grant_permission.sql
-- Admin grant: a permission override, a temporary grant or a scope change.
-- Requires a reason and password re-entry, cannot grant what the actor does not
-- hold, and writes the permission-change log in the same transaction.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION auth.sp_grant_permission(
    p_actor      uuid,
    p_target     uuid,
    p_resource   text,
    p_action     text,
    p_effect     auth.override_effect DEFAULT 'grant',
    p_reason     text DEFAULT NULL,
    p_ends_at    timestamptz DEFAULT NULL,
    p_reauth     boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
    v_permission auth.permissions;
    v_actor_role auth.roles;
    v_target     auth.users;
    v_override_id bigint;
BEGIN
    PERFORM auth.fn_require_permission('permissions', 'edit', NULL, p_actor);

    IF NOT p_reauth THEN
        RAISE EXCEPTION 'Re-authentication is required to change permissions' USING ERRCODE = '42501';
    END IF;
    IF length(btrim(coalesce(p_reason, ''))) < 5 THEN
        RAISE EXCEPTION 'A reason of at least 5 characters is required' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_permission FROM auth.permissions p
     WHERE p.resource = p_resource AND p.action = p_action;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown permission % %', p_action, p_resource USING ERRCODE = '23503';
    END IF;

    SELECT * INTO v_target FROM auth.users u WHERE u.user_id = p_target;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown user %', p_target USING ERRCODE = '23503';
    END IF;

    SELECT * INTO v_actor_role FROM auth.roles r
     WHERE r.role_id = (SELECT u.role_id FROM auth.users u WHERE u.user_id = p_actor);

    -- A delegated manager can only hand out what they hold themselves.
    IF NOT v_actor_role.is_system
       AND NOT auth.fn_has_permission(p_actor, p_resource, p_action, NULL) THEN
        RAISE EXCEPTION 'You cannot grant a permission you do not hold' USING ERRCODE = '42501';
    END IF;

    -- One active override per permission: close any existing one first.
    UPDATE auth.user_permission_overrides o
       SET ends_at = now()
     WHERE o.user_id = p_target
       AND o.permission_id = v_permission.permission_id
       AND (o.ends_at IS NULL OR o.ends_at > now());

    INSERT INTO auth.user_permission_overrides (user_id, permission_id, effect, reason,
                                                ends_at, granted_by)
    VALUES (p_target, v_permission.permission_id, p_effect, p_reason, p_ends_at, p_actor)
    RETURNING override_id INTO v_override_id;

    INSERT INTO audit.permission_change_log (target_user_id, actor_id, change_type, resource,
                                             action, old_value, new_value, reason)
    VALUES (p_target, p_actor, CASE WHEN p_effect = 'grant' THEN 'grant'::auth.change_type
                                    ELSE 'revoke'::auth.change_type END,
            p_resource, p_action, NULL,
            jsonb_build_object('effect', p_effect, 'ends_at', p_ends_at, 'override_id', v_override_id),
            p_reason);

    RETURN jsonb_build_object('status', 'ok', 'override_id', v_override_id, 'effect', p_effect,
                              'temporary', p_ends_at IS NOT NULL);
END $$;

-- Single-shot grant of everything a role holds is never needed; but an admin
-- must be able to end every override and session for one person at once.
CREATE OR REPLACE FUNCTION auth.sp_revoke_all(
    p_actor uuid,
    p_target uuid,
    p_reason text,
    p_reauth boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
    v_overrides integer;
    v_sessions  integer;
BEGIN
    PERFORM auth.fn_require_permission('permissions', 'edit', NULL, p_actor);
    IF NOT p_reauth THEN
        RAISE EXCEPTION 'Re-authentication is required' USING ERRCODE = '42501';
    END IF;
    IF length(btrim(coalesce(p_reason, ''))) < 5 THEN
        RAISE EXCEPTION 'A reason of at least 5 characters is required' USING ERRCODE = '22023';
    END IF;

    UPDATE auth.user_permission_overrides o SET ends_at = now()
     WHERE o.user_id = p_target AND (o.ends_at IS NULL OR o.ends_at > now());
    GET DIAGNOSTICS v_overrides = ROW_COUNT;

    UPDATE auth.sessions s SET revoked_at = now(), revoked_reason = p_reason
     WHERE s.user_id = p_target AND s.revoked_at IS NULL;
    GET DIAGNOSTICS v_sessions = ROW_COUNT;

    INSERT INTO audit.permission_change_log (target_user_id, actor_id, change_type, reason, new_value)
    VALUES (p_target, p_actor, 'revoke', p_reason,
            jsonb_build_object('overrides_ended', v_overrides, 'sessions_revoked', v_sessions));

    RETURN jsonb_build_object('status', 'ok', 'overrides_ended', v_overrides, 'sessions_revoked', v_sessions);
END $$;
