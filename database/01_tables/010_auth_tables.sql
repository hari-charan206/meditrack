-- 010_auth_tables.sql
-- Identity, roles, permission catalogue, overrides, limits, scope, sessions and
-- field visibility. Nothing here decides access on its own; the resolver is
-- auth.fn_has_permission() in 04_functions_procedures/410.

\set ON_ERROR_STOP on

CREATE TABLE auth.roles (
    role_id      bigserial PRIMARY KEY,
    name         text        NOT NULL UNIQUE,
    description  text,
    is_system    boolean     NOT NULL DEFAULT false,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE auth.permissions (
    permission_id bigserial PRIMARY KEY,
    resource      text NOT NULL,
    action        text NOT NULL CHECK (action IN ('view', 'create', 'edit', 'delete', 'approve', 'export')),
    label         text,
    UNIQUE (resource, action)
);

CREATE TABLE auth.role_permissions (
    role_id       bigint      NOT NULL REFERENCES auth.roles (role_id) ON DELETE CASCADE,
    permission_id bigint      NOT NULL REFERENCES auth.permissions (permission_id) ON DELETE CASCADE,
    granted_by    uuid,
    granted_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE auth.users (
    user_id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    username             text        NOT NULL,
    email                text        NOT NULL,
    full_name            text        NOT NULL,
    password_hash        text        NOT NULL,
    role_id              bigint      NOT NULL REFERENCES auth.roles (role_id),
    primary_branch_id    bigint,                 -- FK added in 020 once branches exist
    data_scope           auth.scope_level NOT NULL DEFAULT 'branch',
    is_active            boolean     NOT NULL DEFAULT true,
    must_change_password boolean     NOT NULL DEFAULT false,
    failed_login_attempts integer    NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
    locked_until         timestamptz,
    last_login_at        timestamptz,
    deactivated_at       timestamptz,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT users_username_format CHECK (username ~ '^[A-Za-z0-9._-]{3,40}$'),
    CONSTRAINT users_email_format    CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    CONSTRAINT users_deactivated_consistent CHECK (is_active OR deactivated_at IS NOT NULL)
);

-- Case-insensitive uniqueness without the citext extension.
CREATE UNIQUE INDEX users_username_key ON auth.users (lower(username));
CREATE UNIQUE INDEX users_email_key    ON auth.users (lower(email));
CREATE INDEX users_role_idx            ON auth.users (role_id);

CREATE TABLE auth.sessions (
    session_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid        NOT NULL REFERENCES auth.users (user_id) ON DELETE CASCADE,
    token_hash   text        NOT NULL UNIQUE,      -- sha256 of the refresh token, never the token itself
    issued_at    timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz NOT NULL,
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    revoked_at   timestamptz,
    revoked_reason text,
    ip           text,
    user_agent   text
);

CREATE INDEX sessions_user_active_idx ON auth.sessions (user_id) WHERE revoked_at IS NULL;

-- A grant or deny for one person. A deny always wins (resolution order in 410).
CREATE TABLE auth.user_permission_overrides (
    override_id   bigserial PRIMARY KEY,
    user_id       uuid NOT NULL REFERENCES auth.users (user_id) ON DELETE CASCADE,
    permission_id bigint NOT NULL REFERENCES auth.permissions (permission_id) ON DELETE CASCADE,
    effect        auth.override_effect NOT NULL,
    reason        text,
    starts_at     timestamptz NOT NULL DEFAULT now(),   -- temporary access = ends_at in the future
    ends_at       timestamptz,
    granted_by    uuid REFERENCES auth.users (user_id),
    created_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT overrides_window CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX overrides_user_idx ON auth.user_permission_overrides (user_id, permission_id);

-- Numeric ceilings. Exactly one of role_id / user_id is set: a role default, or
-- a per-user override of it. The per-user row wins.
CREATE TABLE auth.access_limits (
    limit_id   bigserial PRIMARY KEY,
    role_id    bigint REFERENCES auth.roles (role_id) ON DELETE CASCADE,
    user_id    uuid   REFERENCES auth.users (user_id) ON DELETE CASCADE,
    limit_key  text   NOT NULL CHECK (limit_key IN (
                   'discount_pct', 'refund_value', 'writeoff_value', 'po_value', 'export_rows'
               )),
    max_value  numeric(14,2) NOT NULL CHECK (max_value >= 0),
    mode       auth.limit_mode NOT NULL DEFAULT 'block',
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT access_limits_one_owner CHECK (num_nonnulls(role_id, user_id) = 1)
);

CREATE TABLE auth.user_branch_access (
    user_id   uuid   NOT NULL REFERENCES auth.users (user_id) ON DELETE CASCADE,
    branch_id bigint NOT NULL,                    -- FK added in 020
    granted_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, branch_id)
);

CREATE TABLE auth.field_visibility (
    visibility_id bigserial PRIMARY KEY,
    role_id       bigint REFERENCES auth.roles (role_id) ON DELETE CASCADE,
    user_id       uuid   REFERENCES auth.users (user_id) ON DELETE CASCADE,
    field_key     text   NOT NULL,   -- cost_price | mrp | patient_details | supplier_price | margin
    mode          auth.field_mode NOT NULL,
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT field_visibility_one_owner CHECK (num_nonnulls(role_id, user_id) = 1)
);

-- Session values used by audit triggers so the trail can name the operator even
-- when the row was written by a procedure.
CREATE TABLE auth.session_actors (
    request_id text PRIMARY KEY,
    user_id    uuid REFERENCES auth.users (user_id),
    ip         text,
    created_at timestamptz NOT NULL DEFAULT now()
);
