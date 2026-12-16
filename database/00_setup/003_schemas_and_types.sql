-- 003_schemas_and_types.sql
-- Schemas and shared types. The four schemas mirror the blueprint:
--   auth       identity, roles, permissions, sessions, limits, field visibility
--   inventory  master data, suppliers, purchasing, batches, stock, alerts
--   sales      customers, sales, returns, prescriptions, patient safety
--   audit      audit trail, permission history, logins, approvals
-- Purchasing tables live in the inventory schema because they exist to move
-- stock into batches; the blueprint's four-schema layout is kept on purpose.

\set ON_ERROR_STOP on

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS inventory;
CREATE SCHEMA IF NOT EXISTS sales;
CREATE SCHEMA IF NOT EXISTS audit;

COMMENT ON SCHEMA auth      IS 'Identity, roles, permissions, sessions, limits and field visibility';
COMMENT ON SCHEMA inventory IS 'Master data, suppliers, purchasing, batches, stock ledger and alerts';
COMMENT ON SCHEMA sales     IS 'Customers (patients), sales, returns, prescriptions and drug safety';
COMMENT ON SCHEMA audit     IS 'Audit trail, permission changes, logins and the approval queue';

-- ---------------------------------------------------------------------------
-- Identity and access
-- ---------------------------------------------------------------------------
DO $$ BEGIN
    CREATE TYPE auth.scope_level AS ENUM ('own', 'branch', 'branches', 'all');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE auth.override_effect AS ENUM ('grant', 'deny');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE auth.limit_mode AS ENUM ('block', 'approval');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE auth.field_mode AS ENUM ('show', 'mask', 'hide');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE auth.change_type AS ENUM (
        'role_change', 'grant', 'revoke', 'limit_change', 'scope_change',
        'field_visibility', 'activate', 'deactivate', 'break_glass'
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- Master data and inventory
-- ---------------------------------------------------------------------------
DO $$ BEGIN
    CREATE TYPE inventory.drug_schedule AS ENUM ('none', 'H', 'H1', 'X');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE inventory.batch_status AS ENUM ('active', 'quarantine', 'expired', 'written_off', 'depleted');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE inventory.movement_type AS ENUM (
        'receipt', 'sale', 'return_in', 'return_out', 'adjustment',
        'transfer_out', 'transfer_in', 'write_off', 'count_correction'
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE inventory.transfer_status AS ENUM ('pending', 'approved', 'in_transit', 'received', 'cancelled', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE inventory.po_status AS ENUM ('draft', 'pending_approval', 'approved', 'partially_received', 'received', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE inventory.count_status AS ENUM ('open', 'counting', 'posted', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE inventory.expiry_bucket AS ENUM ('expired', 'd30', 'd60', 'd90', 'safe');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE inventory.alert_severity AS ENUM ('info', 'warning', 'critical');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE inventory.alert_status AS ENUM ('open', 'acknowledged', 'resolved');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE inventory.notification_channel AS ENUM ('email', 'sms', 'in_app');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Domains give every money and quantity column one definition of validity.
DO $$ BEGIN
    CREATE DOMAIN public.money_amount AS numeric(12,2) CHECK (VALUE >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE DOMAIN public.qty_amount AS numeric(12,3) CHECK (VALUE >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE DOMAIN public.percent_amount AS numeric(5,2) CHECK (VALUE >= 0 AND VALUE <= 100);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- Sales, prescriptions, safety
-- ---------------------------------------------------------------------------
DO $$ BEGIN
    CREATE TYPE sales.sale_status AS ENUM ('completed', 'void', 'partially_returned', 'returned');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE sales.payment_mode AS ENUM ('cash', 'card', 'upi', 'credit', 'wallet');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE sales.payment_status AS ENUM ('paid', 'partial', 'unpaid', 'refunded');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE sales.return_status AS ENUM ('pending', 'approved', 'rejected', 'completed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE sales.prescription_status AS ENUM ('pending', 'verified', 'dispensed', 'rejected', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE sales.interaction_severity AS ENUM ('minor', 'moderate', 'major', 'contraindicated');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------------
DO $$ BEGIN
    CREATE TYPE audit.approval_status AS ENUM ('pending', 'approved', 'rejected', 'cancelled', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE audit.audit_action AS ENUM ('INSERT', 'UPDATE', 'DELETE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- Session helpers
-- ---------------------------------------------------------------------------
-- Every request runs inside a transaction that sets these local GUCs. They are
-- the only trusted source of "who is asking" for permissions, RLS and auditing;
-- a value supplied in a request body is never used.
CREATE OR REPLACE FUNCTION auth.current_user_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('app.user_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION auth.current_branch_id() RETURNS bigint
LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('app.branch_id', true), '')::bigint;
$$;

CREATE OR REPLACE FUNCTION auth.current_request_id() RETURNS text
LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('app.request_id', true), '');
$$;

CREATE OR REPLACE FUNCTION auth.current_ip() RETURNS text
LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('app.ip', true), '');
$$;

-- Single updated_at trigger function used by every table that has the column.
CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END $$;
