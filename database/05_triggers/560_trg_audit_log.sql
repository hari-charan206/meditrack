-- 560_trg_audit_log.sql
-- Generic row audit: who changed what, old and new values as JSON.
-- Guarded against self-recursion (no audit trigger is ever attached to the audit
-- schema), which the blueprint's plain "log every change" rule would otherwise
-- cause: a trigger on audit_log writing to audit_log loops forever.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION audit.tg_audit_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = audit, auth, public
AS $$
DECLARE
    v_old    jsonb;
    v_new    jsonb;
    v_pk     text;
    v_branch bigint;
BEGIN
    IF TG_TABLE_SCHEMA = 'audit' THEN
        RETURN NULL;
    END IF;

    IF TG_OP IN ('UPDATE', 'DELETE') THEN v_old := to_jsonb(OLD); END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN v_new := to_jsonb(NEW); END IF;

    -- Credentials are never evidence: keep hashes out of the audit trail.
    IF v_old IS NOT NULL THEN
        v_old := v_old - 'password_hash' - 'token_hash' - 'mfa_secret';
    END IF;
    IF v_new IS NOT NULL THEN
        v_new := v_new - 'password_hash' - 'token_hash' - 'mfa_secret';
    END IF;

    v_pk := coalesce(
        v_new ->> 'user_id', v_new ->> 'medicine_id', v_new ->> 'batch_id',
        v_new ->> 'sale_id', v_new ->> 'approval_id', v_new ->> 'role_id',
        v_new ->> 'adjustment_id', v_new ->> 'permission_id', v_new ->> 'customer_id',
        v_old ->> 'user_id', v_old ->> 'medicine_id'
    );

    v_branch := NULLIF(coalesce(v_new ->> 'branch_id', v_old ->> 'branch_id'), '')::bigint;

    INSERT INTO audit.audit_log (table_name, record_pk, action, old_values, new_values,
                                 changed_by, changed_by_name, branch_id, ip, request_id)
    VALUES (
        TG_TABLE_SCHEMA || '.' || TG_TABLE_NAME,
        v_pk,
        TG_OP::audit.audit_action,
        v_old, v_new,
        auth.current_user_id(),
        coalesce((SELECT u.username FROM auth.users u WHERE u.user_id = auth.current_user_id()),
                 current_user, 'system'),
        v_branch,
        auth.current_ip(),
        auth.current_request_id()
    );

    RETURN NULL;
END $$;

DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'auth.users',
        'auth.roles',
        'auth.role_permissions',
        'auth.user_permission_overrides',
        'auth.access_limits',
        'inventory.medicines',
        'inventory.stock_adjustments',
        'inventory.purchase_orders',
        'sales.sales',
        'sales.prescriptions',
        'sales.restricted_drug_register'
    ] LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_log ON %s', t);
        EXECUTE format(
            'CREATE TRIGGER trg_audit_log AFTER INSERT OR UPDATE OR DELETE ON %s
             FOR EACH ROW EXECUTE FUNCTION audit.tg_audit_log()', t);
    END LOOP;
END $$;
