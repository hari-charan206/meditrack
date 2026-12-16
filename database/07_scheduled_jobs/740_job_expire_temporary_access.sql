-- 740_job_expire_temporary_access.sql
-- Temporary grants stop working on their end date by themselves (the resolver
-- checks ends_at), so this job only tidies storage: it removes grants that
-- expired more than 30 days ago and expires stale approval requests.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION auth.fn_job_expire_temporary_access()
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
    v_grants integer;
    v_approvals integer;
BEGIN
    DELETE FROM auth.user_permission_overrides o
     WHERE o.ends_at IS NOT NULL
       AND o.ends_at < now() - interval '30 days';
    GET DIAGNOSTICS v_grants = ROW_COUNT;

    UPDATE audit.approval_requests a
       SET status = 'expired'
     WHERE a.status = 'pending'
       AND a.expires_at IS NOT NULL
       AND a.expires_at < now();
    GET DIAGNOSTICS v_approvals = ROW_COUNT;

    RETURN v_grants + v_approvals;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        BEGIN PERFORM cron.unschedule('meditrack_expire_access'); EXCEPTION WHEN OTHERS THEN NULL; END;
        PERFORM cron.schedule('meditrack_expire_access', '30 3 * * *',
                              'SELECT auth.fn_job_expire_temporary_access()');
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Could not schedule access expiry: %', SQLERRM;
END $$;
