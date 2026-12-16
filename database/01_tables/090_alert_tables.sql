-- 090_alert_tables.sql
-- Alert rules, generated alerts and the outbound notification queue.
-- Rules are data, not code: the admin can change thresholds without a release.

\set ON_ERROR_STOP on

CREATE TABLE inventory.alert_rules (
    rule_id     bigserial PRIMARY KEY,
    rule_key    text NOT NULL UNIQUE,
    name        text NOT NULL,
    severity    inventory.alert_severity NOT NULL DEFAULT 'warning',
    threshold_days integer,               -- expiry rules: warn inside N days
    threshold_qty  numeric(12,3),         -- stock rules: warn at or below N
    notify_roles   text[] NOT NULL DEFAULT '{}',
    notify_email   boolean NOT NULL DEFAULT false,
    notify_sms     boolean NOT NULL DEFAULT false,
    is_active      boolean NOT NULL DEFAULT true,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE inventory.alerts (
    alert_id    bigserial PRIMARY KEY,
    rule_key    text NOT NULL REFERENCES inventory.alert_rules (rule_key) ON UPDATE CASCADE,
    severity    inventory.alert_severity NOT NULL DEFAULT 'warning',
    title       text NOT NULL,
    message     text NOT NULL,
    branch_id   bigint REFERENCES inventory.branches (branch_id),
    medicine_id bigint REFERENCES inventory.medicines (medicine_id),
    batch_id    bigint REFERENCES inventory.batches (batch_id),
    status      inventory.alert_status NOT NULL DEFAULT 'open',
    acknowledged_by uuid,
    acknowledged_at timestamptz,
    resolved_at timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now(),
    -- one open alert per rule and subject; re-raising updates the same row
    dedupe_key  text NOT NULL
);

CREATE UNIQUE INDEX alerts_open_dedupe_idx ON inventory.alerts (dedupe_key) WHERE status = 'open';
CREATE INDEX alerts_branch_idx ON inventory.alerts (branch_id, status, created_at DESC);

CREATE TABLE inventory.notification_queue (
    notification_id bigserial PRIMARY KEY,
    channel     inventory.notification_channel NOT NULL,
    recipient   text NOT NULL,
    subject     text,
    body        text NOT NULL,
    alert_id    bigint REFERENCES inventory.alerts (alert_id) ON DELETE CASCADE,
    status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
    attempts    integer NOT NULL DEFAULT 0,
    last_error  text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    sent_at     timestamptz
);

CREATE INDEX notifications_pending_idx ON inventory.notification_queue (status) WHERE status = 'pending';
