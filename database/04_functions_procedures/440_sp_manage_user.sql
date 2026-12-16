-- 440_sp_manage_user.sql
-- Create, update, deactivate, reactivate, reassign role, scope or branch.
-- Deactivation keeps history (no DELETE); the last-admin guard lives in the
-- 580 trigger so it also protects direct SQL edits.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION auth.sp_manage_user(
    p_actor      uuid,
    p_action     text,                -- create | update | deactivate | reactivate | set_role | set_scope | set_branch
    p_user_id    uuid    DEFAULT NULL,
    p_username   text    DEFAULT NULL,
    p_email      text    DEFAULT NULL,
    p_full_name  text    DEFAULT NULL,
    p_password_hash text DEFAULT NULL,
    p_role_id    bigint  DEFAULT NULL,
    p_branch_id  bigint  DEFAULT NULL,
    p_scope      auth.scope_level DEFAULT NULL,
    p_reason     text    DEFAULT NULL,
    p_reauth     boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
    v_user auth.users;
    v_old  jsonb;
BEGIN
    PERFORM auth.fn_require_permission('users', 'edit', NULL, p_actor);

    IF p_action <> 'create' AND NOT p_reauth THEN
        RAISE EXCEPTION 'Re-authentication is required' USING ERRCODE = '42501';
    END IF;

    IF p_action = 'create' THEN
        IF p_username IS NULL OR p_email IS NULL OR p_full_name IS NULL
           OR p_password_hash IS NULL OR p_role_id IS NULL THEN
            RAISE EXCEPTION 'username, email, full_name, password and role are required' USING ERRCODE = '22023';
        END IF;
        IF p_scope IS NOT NULL AND p_branch_id IS NULL AND p_scope IN ('branch', 'own') THEN
            RAISE EXCEPTION 'A branch is required for a branch-scoped user' USING ERRCODE = '22023';
        END IF;

        INSERT INTO auth.users (username, email, full_name, password_hash, role_id,
                                primary_branch_id, data_scope, must_change_password)
        VALUES (lower(p_username), lower(p_email), p_full_name, p_password_hash, p_role_id,
                p_branch_id, coalesce(p_scope, 'branch'), true)
        RETURNING * INTO v_user;

        INSERT INTO audit.permission_change_log (target_user_id, actor_id, change_type, reason, new_value)
        VALUES (v_user.user_id, p_actor, 'grant', coalesce(p_reason, 'user created'),
                jsonb_build_object('username', v_user.username, 'role_id', p_role_id));

        RETURN jsonb_build_object('status', 'ok', 'user_id', v_user.user_id);
    END IF;

    SELECT * INTO v_user FROM auth.users u WHERE u.user_id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown user %', p_user_id USING ERRCODE = '23503';
    END IF;
    v_old := to_jsonb(v_user) - 'password_hash';

    IF p_action = 'update' THEN
        UPDATE auth.users u
           SET username = coalesce(lower(p_username), u.username),
               email = coalesce(lower(p_email), u.email),
               full_name = coalesce(p_full_name, u.full_name),
               updated_at = now()
         WHERE u.user_id = p_user_id;

    ELSIF p_action = 'deactivate' THEN
        IF p_user_id = p_actor THEN
            RAISE EXCEPTION 'You cannot deactivate your own account' USING ERRCODE = '42501';
        END IF;
        UPDATE auth.users u
           SET is_active = false, deactivated_at = now(),
               data_scope = u.data_scope
         WHERE u.user_id = p_user_id;

    ELSIF p_action = 'reactivate' THEN
        UPDATE auth.users u SET is_active = true, deactivated_at = NULL, failed_login_attempts = 0,
                               locked_until = NULL
         WHERE u.user_id = p_user_id;

    ELSIF p_action = 'set_role' THEN
        IF p_role_id IS NULL THEN
            RAISE EXCEPTION 'role_id is required' USING ERRCODE = '22023';
        END IF;
        UPDATE auth.users u SET role_id = p_role_id WHERE u.user_id = p_user_id;

    ELSIF p_action = 'set_scope' THEN
        IF p_scope IS NULL THEN
            RAISE EXCEPTION 'scope is required' USING ERRCODE = '22023';
        END IF;
        UPDATE auth.users u SET data_scope = p_scope WHERE u.user_id = p_user_id;

    ELSIF p_action = 'set_branch' THEN
        UPDATE auth.users u SET primary_branch_id = coalesce(p_branch_id, u.primary_branch_id)
         WHERE u.user_id = p_user_id;

    ELSE
        RAISE EXCEPTION 'Unknown user action %', p_action USING ERRCODE = '22023';
    END IF;

    IF p_action IN ('deactivate', 'set_role', 'set_scope', 'set_branch') THEN
        UPDATE auth.sessions s SET revoked_at = now(), revoked_reason = coalesce(p_reason, p_action)
         WHERE s.user_id = p_user_id AND s.revoked_at IS NULL;
    END IF;

    INSERT INTO audit.permission_change_log (target_user_id, actor_id, change_type, reason, old_value, new_value)
    VALUES (p_user_id, p_actor,
            CASE p_action WHEN 'deactivate' THEN 'deactivate'::auth.change_type
                          WHEN 'reactivate' THEN 'activate'::auth.change_type
                          WHEN 'set_scope' THEN 'scope_change'::auth.change_type
                          ELSE 'role_change'::auth.change_type END,
            coalesce(p_reason, p_action), v_old,
            jsonb_build_object('action', p_action, 'role_id', p_role_id, 'scope', p_scope,
                               'branch_id', p_branch_id));

    RETURN jsonb_build_object('status', 'ok', 'user_id', p_user_id, 'action', p_action);
END $$;
