-- 410_fn_has_permission.sql
-- The permission resolver. Every route, every procedure and every RLS policy
-- asks this one function, so there is exactly one answer to "may this person do
-- this here" in the whole system.
--
-- Resolution order (blueprint 5.2):
--   1. account must exist and be active
--   2. an active explicit DENY wins, always
--   3. an active user GRANT allows (skipping the role)
--   4. otherwise the role must hold the permission
--   5. the record must be inside the user's data scope
--
-- SECURITY DEFINER is required: the resolver reads auth tables that are
-- protected by RLS policies which themselves call the resolver. Running as the
-- function owner breaks that recursion instead of hitting "infinite recursion
-- detected in policy for relation".

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION auth.fn_has_permission(
    p_user_id  uuid,
    p_resource text,
    p_action   text,
    p_branch_id bigint DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = auth, inventory, public
AS $$
DECLARE
    v_user      auth.users;
    v_allowed   boolean;
    v_scope     auth.scope_level;
BEGIN
    IF p_user_id IS NULL OR p_resource IS NULL OR p_action IS NULL THEN
        RETURN false;
    END IF;

    SELECT * INTO v_user FROM auth.users u WHERE u.user_id = p_user_id;
    IF NOT FOUND OR NOT v_user.is_active THEN
        RETURN false;
    END IF;

    -- 2. deny beats everything
    IF EXISTS (
        SELECT 1
        FROM auth.user_permission_overrides o
        JOIN auth.permissions p ON p.permission_id = o.permission_id
        WHERE o.user_id = p_user_id
          AND o.effect = 'deny'
          AND p.resource = p_resource
          AND p.action = p_action
          AND o.starts_at <= now()
          AND (o.ends_at IS NULL OR o.ends_at > now())
    ) THEN
        RETURN false;
    END IF;

    -- 3. an active personal grant
    v_allowed := EXISTS (
        SELECT 1
        FROM auth.user_permission_overrides o
        JOIN auth.permissions p ON p.permission_id = o.permission_id
        WHERE o.user_id = p_user_id
          AND o.effect = 'grant'
          AND p.resource = p_resource
          AND p.action = p_action
          AND o.starts_at <= now()
          AND (o.ends_at IS NULL OR o.ends_at > now())
    );

    -- 4. the role
    IF NOT v_allowed THEN
        v_allowed := EXISTS (
            SELECT 1
            FROM auth.role_permissions rp
            JOIN auth.permissions p ON p.permission_id = rp.permission_id
            WHERE rp.role_id = v_user.role_id
              AND p.resource = p_resource
              AND p.action = p_action
        );
    END IF;

    IF NOT v_allowed THEN
        RETURN false;
    END IF;

    -- 5. data scope for the branch the action targets
    IF p_branch_id IS NULL THEN
        RETURN true;
    END IF;

    v_scope := v_user.data_scope;
    RETURN CASE v_scope
        WHEN 'all' THEN true
        WHEN 'branch' THEN v_user.primary_branch_id = p_branch_id
        WHEN 'branches' THEN EXISTS (
            SELECT 1 FROM auth.user_branch_access uba
            WHERE uba.user_id = p_user_id AND uba.branch_id = p_branch_id
        )
        WHEN 'own' THEN v_user.primary_branch_id = p_branch_id
        ELSE false
    END;
END $$;

COMMENT ON FUNCTION auth.fn_has_permission(uuid, text, text, bigint) IS
    'Single source of truth for authorization: deny > grant > role > default deny, then data scope.';

-- Convenience wrapper for the current request's actor.
CREATE OR REPLACE FUNCTION auth.fn_can(p_resource text, p_action text, p_branch_id bigint DEFAULT NULL)
RETURNS boolean
LANGUAGE sql STABLE
AS $$
    SELECT auth.fn_has_permission(auth.current_user_id(), p_resource, p_action, p_branch_id);
$$;

-- Raises 42501 (the SQLSTATE the backend maps to HTTP 403) when not allowed.
CREATE OR REPLACE FUNCTION auth.fn_require_permission(
    p_resource  text,
    p_action    text,
    p_branch_id bigint DEFAULT NULL,
    p_actor     uuid DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
    v_actor uuid := coalesce(p_actor, auth.current_user_id());
BEGIN
    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    IF NOT auth.fn_has_permission(v_actor, p_resource, p_action, p_branch_id) THEN
        RAISE EXCEPTION 'Permission denied: % on %', p_action, p_resource
            USING ERRCODE = '42501',
                  DETAIL = format('user=%s branch=%s', v_actor, coalesce(p_branch_id::text, 'any'));
    END IF;
END $$;

-- Effective limit for a user: their own row wins over the role default.
CREATE OR REPLACE FUNCTION auth.fn_limit(p_user_id uuid, p_limit_key text)
RETURNS TABLE (max_value numeric, mode auth.limit_mode)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = auth, public
AS $$
    SELECT al.max_value, al.mode
    FROM auth.access_limits al
    WHERE al.limit_key = p_limit_key
      AND (
            al.user_id = p_user_id
         OR al.role_id = (SELECT u.role_id FROM auth.users u WHERE u.user_id = p_user_id)
      )
    ORDER BY (al.user_id IS NULL), al.max_value DESC
    LIMIT 1;
$$;

-- Field masking: cost price, patient details and margins per role or user.
CREATE OR REPLACE FUNCTION auth.fn_field_mode(p_user_id uuid, p_field_key text)
RETURNS auth.field_mode
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = auth, public
AS $$
    SELECT coalesce(
        (SELECT fv.mode FROM auth.field_visibility fv
          WHERE fv.user_id = p_user_id AND fv.field_key = p_field_key),
        (SELECT fv.mode FROM auth.field_visibility fv
          WHERE fv.role_id = (SELECT u.role_id FROM auth.users u WHERE u.user_id = p_user_id)
            AND fv.field_key = p_field_key),
        'show'::auth.field_mode
    );
$$;

-- The one place a limit is turned into a decision.
--   < within limit        -> NULL
--   block mode            -> raises 42501 (nothing is written)
--   approval mode         -> inserts a pending request and returns its id; the
--                            caller must stop and report "sent for approval".
-- A previously approved request id is consumed here, so one approval can only
-- be spent once.
CREATE OR REPLACE FUNCTION auth.fn_check_limit(
    p_user_id     uuid,
    p_limit_key   text,
    p_value       numeric,
    p_request_type text DEFAULT NULL,
    p_branch_id   bigint DEFAULT NULL,
    p_summary     text DEFAULT NULL,
    p_payload     jsonb DEFAULT '{}'::jsonb,
    p_approval_id bigint DEFAULT NULL
) RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = auth, audit, inventory, public
AS $$
DECLARE
    v_limit numeric;
    v_mode  auth.limit_mode;
    v_approval_id bigint;
    v_request audit.approval_requests;
BEGIN
    -- Spending an approval that has already been granted.
    IF p_approval_id IS NOT NULL THEN
        SELECT * INTO v_request FROM audit.approval_requests a WHERE a.approval_id = p_approval_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Approval % not found', p_approval_id USING ERRCODE = '42501';
        END IF;
        IF v_request.status <> 'approved' THEN
            RAISE EXCEPTION 'Approval % is %, not approved', p_approval_id, v_request.status USING ERRCODE = '42501';
        END IF;
        IF v_request.decided_by = p_user_id THEN
            RAISE EXCEPTION 'You cannot use an approval you granted yourself' USING ERRCODE = '42501';
        END IF;
        IF v_request.expires_at IS NOT NULL AND v_request.expires_at < now() THEN
            RAISE EXCEPTION 'Approval % has expired', p_approval_id USING ERRCODE = '42501';
        END IF;
        IF EXISTS (SELECT 1 FROM audit.approval_usage u WHERE u.approval_id = p_approval_id) THEN
            RAISE EXCEPTION 'Approval % has already been used', p_approval_id USING ERRCODE = '42501';
        END IF;
        INSERT INTO audit.approval_usage (approval_id, used_by, reference_type)
        VALUES (p_approval_id, p_user_id, p_request_type);
        RETURN p_approval_id;
    END IF;

    SELECT l.max_value, l.mode INTO v_limit, v_mode
    FROM auth.fn_limit(p_user_id, p_limit_key) l;

    IF v_limit IS NULL THEN
        RETURN NULL;    -- no cap configured
    END IF;
    IF p_value IS NULL OR p_value <= v_limit THEN
        RETURN NULL;    -- within the ceiling
    END IF;

    IF v_mode = 'block' THEN
        RAISE EXCEPTION 'Limit exceeded: % is % but your maximum is %', p_limit_key, p_value, v_limit
            USING ERRCODE = '42501';
    END IF;

    INSERT INTO audit.approval_requests (
        request_type, branch_id, amount, limit_key, limit_value,
        payload, summary, requested_by, expires_at
    ) VALUES (
        coalesce(p_request_type, 'discount'), p_branch_id, p_value, p_limit_key, v_limit,
        coalesce(p_payload, '{}'::jsonb),
        coalesce(p_summary, format('%s above limit', p_limit_key)),
        p_user_id, now() + interval '7 days'
    )
    RETURNING approval_id INTO v_approval_id;

    RETURN v_approval_id;
END $$;

COMMENT ON FUNCTION auth.fn_check_limit(uuid, text, numeric, text, bigint, text, jsonb, bigint) IS
    'Returns NULL within limit, the approval id when queued or consumed, and raises 42501 when blocked.';
