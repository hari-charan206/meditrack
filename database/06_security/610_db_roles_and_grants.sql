-- 610_db_roles_and_grants.sql
-- Database roles for deployment:
--   meditrack_app       the API. Reads and writes operational data.
--   meditrack_readonly  reporting-only. No writes, no sensitive columns.
--   meditrack_admin     migrations and backups.
--
-- The audit log is append-only for the application: no UPDATE or DELETE grant.
-- Locally the backend connects as the superuser (which bypasses RLS and grants),
-- so these roles matter on a real deployment; the application still enforces
-- every rule through procedures and the permission resolver.

\set ON_ERROR_STOP on

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'meditrack_app') THEN
        CREATE ROLE meditrack_app LOGIN PASSWORD 'meditrack_app_change_me';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'meditrack_readonly') THEN
        CREATE ROLE meditrack_readonly LOGIN PASSWORD 'meditrack_ro_change_me';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'meditrack_admin') THEN
        CREATE ROLE meditrack_admin LOGIN PASSWORD 'meditrack_admin_change_me';
    END IF;
EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'Not a superuser: skipping role creation (expected on managed Postgres).';
END $$;

GRANT USAGE ON SCHEMA auth, inventory, sales, audit TO meditrack_app;
GRANT USAGE ON SCHEMA auth, inventory, sales, audit TO meditrack_readonly;
GRANT USAGE ON SCHEMA auth, inventory, sales, audit TO meditrack_admin;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA auth, inventory, sales TO meditrack_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA audit TO meditrack_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA auth, inventory, sales, audit TO meditrack_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth, inventory, sales, audit TO meditrack_app;

GRANT SELECT ON ALL TABLES IN SCHEMA auth, inventory, sales, audit TO meditrack_readonly;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth, inventory, sales, audit TO meditrack_readonly;

GRANT ALL ON ALL TABLES IN SCHEMA auth, inventory, sales, audit TO meditrack_admin;
GRANT ALL ON ALL SEQUENCES IN SCHEMA auth, inventory, sales, audit TO meditrack_admin;

-- Audit trail is append-only.
REVOKE UPDATE, DELETE ON audit.audit_log FROM meditrack_app, meditrack_readonly;
REVOKE UPDATE, DELETE ON audit.permission_change_log FROM meditrack_app, meditrack_readonly;
REVOKE UPDATE, DELETE ON audit.login_history FROM meditrack_app, meditrack_readonly;
REVOKE UPDATE, DELETE ON audit.approval_usage FROM meditrack_app, meditrack_readonly;

DO $$
DECLARE
    r record;
BEGIN
    FOR r IN
        SELECT child.relname
        FROM pg_inherits i
        JOIN pg_class parent ON parent.oid = i.inhparent
        JOIN pg_class child ON child.oid = i.inhrelid
        JOIN pg_namespace n ON n.oid = parent.relnamespace
        WHERE n.nspname = 'audit' AND parent.relname IN ('audit_log')
    LOOP
        EXECUTE format('REVOKE UPDATE, DELETE ON audit.%I FROM meditrack_app, meditrack_readonly', r.relname);
    END LOOP;
END $$;

-- Stock quantity may only be changed by the ledger trigger, never by the API.
REVOKE UPDATE (qty_on_hand, qty_received) ON inventory.batches FROM meditrack_app;

-- Future tables and sequences inherit these grants.
ALTER DEFAULT PRIVILEGES IN SCHEMA auth, inventory, sales, audit
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO meditrack_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA auth, inventory, sales, audit
    GRANT SELECT ON TABLES TO meditrack_readonly;
ALTER DEFAULT PRIVILEGES IN SCHEMA auth, inventory, sales, audit
    GRANT USAGE, SELECT ON SEQUENCES TO meditrack_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA auth, inventory, sales, audit
    GRANT EXECUTE ON FUNCTIONS TO meditrack_app;
