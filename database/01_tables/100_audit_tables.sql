-- 100_audit_tables.sql
-- Tamper-resistant history: row-level audit trail (partitioned monthly), the
-- permission-change log, login history and the approval queue.
--
-- The audit log is append-only: no application role is granted UPDATE or DELETE
-- on it (06_security/610), and the 560 trigger ignores the audit schema so it
-- cannot recurse into itself.

\set ON_ERROR_STOP on

CREATE TABLE audit.audit_log (
    log_id      bigint GENERATED ALWAYS AS IDENTITY,
    changed_at  timestamptz NOT NULL DEFAULT now(),
    table_name  text NOT NULL,
    record_pk   text,
    action      audit.audit_action NOT NULL,
    old_values  jsonb,
    new_values  jsonb,
    changed_by  uuid,
    changed_by_name text,
    branch_id   bigint,
    ip          text,
    request_id  text,
    PRIMARY KEY (log_id, changed_at)
) PARTITION BY RANGE (changed_at);

CREATE INDEX audit_log_table_idx ON audit.audit_log (table_name, changed_at DESC);
CREATE INDEX audit_log_user_idx  ON audit.audit_log (changed_by, changed_at DESC);

CREATE TABLE audit.permission_change_log (
    change_id    bigserial PRIMARY KEY,
    target_user_id uuid REFERENCES auth.users (user_id),
    actor_id     uuid REFERENCES auth.users (user_id),
    change_type  auth.change_type NOT NULL,
    resource     text,
    action       text,
    old_value    jsonb,
    new_value    jsonb,
    reason       text NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX permission_change_target_idx ON audit.permission_change_log (target_user_id, created_at DESC);

CREATE TABLE audit.login_history (
    login_id   bigserial PRIMARY KEY,
    user_id    uuid REFERENCES auth.users (user_id) ON DELETE SET NULL,
    username   text NOT NULL,
    success    boolean NOT NULL,
    failure_reason text,
    ip         text,
    user_agent text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX login_history_user_idx ON audit.login_history (user_id, created_at DESC);
CREATE INDEX login_history_time_idx ON audit.login_history (created_at DESC);

-- Actions that exceeded a user's limit wait here instead of failing silently.
CREATE TABLE audit.approval_requests (
    approval_id   bigserial PRIMARY KEY,
    request_type  text NOT NULL CHECK (request_type IN (
                      'discount', 'write_off', 'purchase_order', 'stock_adjustment'
                  )),
    branch_id     bigint REFERENCES inventory.branches (branch_id),
    amount        public.money_amount NOT NULL DEFAULT 0,
    limit_key     text,
    limit_value   numeric(14,2),
    payload       jsonb NOT NULL DEFAULT '{}'::jsonb,
    summary       text NOT NULL,
    status        audit.approval_status NOT NULL DEFAULT 'pending',
    requested_by  uuid NOT NULL,
    decided_by    uuid,
    decision_reason text,
    decided_at    timestamptz,
    expires_at    timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    -- nobody approves their own request, and the decider cannot be the requester
    CONSTRAINT approval_not_self CHECK (decided_by IS NULL OR decided_by <> requested_by)
);

CREATE INDEX approvals_pending_idx ON audit.approval_requests (status, created_at DESC);
CREATE INDEX approvals_requester_idx ON audit.approval_requests (requested_by, created_at DESC);

-- Tracks a performed action against its approval, so one approval cannot be
-- reused for a second discounted sale.
CREATE TABLE audit.approval_usage (
    usage_id    bigserial PRIMARY KEY,
    approval_id bigint NOT NULL REFERENCES audit.approval_requests (approval_id),
    used_by     uuid NOT NULL,
    reference_type text,
    reference_id bigint,
    used_at     timestamptz NOT NULL DEFAULT now(),
    UNIQUE (approval_id)
);
