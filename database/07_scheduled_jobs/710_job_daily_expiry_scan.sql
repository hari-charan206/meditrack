-- 710_job_daily_expiry_scan.sql
-- Nightly: flip expired batches to 'expired' and raise alerts for stock inside
-- the 30/60/90 day windows. Safe to run by hand (idempotent), which is also how
-- it works when pg_cron is not installed.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION inventory.fn_job_daily_expiry_scan()
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
    v_expired integer;
    v_alerts  integer := 0;
    r record;
BEGIN
    UPDATE inventory.batches b
       SET status = 'expired'
     WHERE b.expiry_date < CURRENT_DATE
       AND b.status = 'active'
       AND b.qty_on_hand > 0;
    GET DIAGNOSTICS v_expired = ROW_COUNT;

    FOR r IN
        SELECT b.branch_id, b.medicine_id, b.batch_id, b.expiry_date,
               (b.expiry_date - CURRENT_DATE) AS days_left, m.name
        FROM inventory.batches b
        JOIN inventory.medicines m ON m.medicine_id = b.medicine_id
        WHERE b.qty_on_hand > 0
          AND b.status IN ('active', 'quarantine')
          AND b.expiry_date BETWEEN CURRENT_DATE AND CURRENT_DATE + 90
    LOOP
        INSERT INTO inventory.alerts (rule_key, severity, title, message, branch_id,
                                      medicine_id, batch_id, dedupe_key)
        VALUES ('near_expiry',
                CASE WHEN r.days_left <= 30 THEN 'critical'::inventory.alert_severity
                     ELSE 'warning'::inventory.alert_severity END,
                format('Expiring in %s days: %s', r.days_left, r.name),
                format('%s expires on %s.', r.name, r.expiry_date),
                r.branch_id, r.medicine_id, r.batch_id,
                format('near_expiry:%s:%s:%s', r.branch_id, r.medicine_id, r.expiry_date))
        ON CONFLICT (dedupe_key) WHERE status = 'open'
        DO UPDATE SET message = EXCLUDED.message, severity = EXCLUDED.severity;
        v_alerts := v_alerts + 1;
    END LOOP;

    RETURN v_expired + v_alerts;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        BEGIN
            PERFORM cron.unschedule('meditrack_daily_expiry');
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        PERFORM cron.schedule('meditrack_daily_expiry', '0 1 * * *',
                              'SELECT inventory.fn_job_daily_expiry_scan()');
        RAISE NOTICE 'Scheduled meditrack_daily_expiry at 01:00.';
    ELSE
        RAISE NOTICE 'pg_cron absent: run inventory.fn_job_daily_expiry_scan() from the backend scheduler.';
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Could not schedule expiry scan: %', SQLERRM;
END $$;
