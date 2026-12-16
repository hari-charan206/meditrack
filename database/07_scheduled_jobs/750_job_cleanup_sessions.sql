-- 750_job_cleanup_sessions.sql
-- Purges stale sessions, delivered notifications and resolved alerts older than
-- the retention window, keeping the hot tables small.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION audit.fn_job_cleanup_sessions()
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
    v_sessions integer;
    v_notifications integer;
    v_alerts integer;
BEGIN
    DELETE FROM auth.sessions s
     WHERE s.expires_at < now() - interval '30 days'
        OR (s.revoked_at IS NOT NULL AND s.revoked_at < now() - interval '30 days');
    GET DIAGNOSTICS v_sessions = ROW_COUNT;

    DELETE FROM inventory.notification_queue n
     WHERE n.status IN ('sent', 'failed', 'skipped')
       AND n.created_at < now() - interval '60 days';
    GET DIAGNOSTICS v_notifications = ROW_COUNT;

    DELETE FROM inventory.alerts a
     WHERE a.status = 'resolved'
       AND a.resolved_at < now() - interval '180 days';
    GET DIAGNOSTICS v_alerts = ROW_COUNT;

    DELETE FROM auth.session_actors sa WHERE sa.created_at < now() - interval '7 days';

    RETURN v_sessions + v_notifications + v_alerts;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        BEGIN PERFORM cron.unschedule('meditrack_cleanup'); EXCEPTION WHEN OTHERS THEN NULL; END;
        PERFORM cron.schedule('meditrack_cleanup', '0 4 * * *',
                              'SELECT audit.fn_job_cleanup_sessions()');
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Could not schedule cleanup: %', SQLERRM;
END $$;
