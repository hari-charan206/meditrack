-- 720_job_low_stock_check.sql
-- Periodic reorder-point check across every branch, raising one open alert per
-- medicine and branch and queueing an in-app notification.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION inventory.fn_job_low_stock_check()
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
    v_count integer := 0;
    r record;
BEGIN
    FOR r IN
        SELECT v.branch_id, v.medicine_id, v.medicine_name, v.qty_on_hand, v.reorder_point
        FROM inventory.v_low_stock_reorder v
    LOOP
        INSERT INTO inventory.alerts (rule_key, severity, title, message, branch_id,
                                     medicine_id, dedupe_key)
        VALUES ('low_stock',
                CASE WHEN r.qty_on_hand = 0 THEN 'critical'::inventory.alert_severity
                     ELSE 'warning'::inventory.alert_severity END,
                format('Low stock: %s', r.medicine_name),
                format('%s is at %s units (reorder point %s).',
                       r.medicine_name, r.qty_on_hand, r.reorder_point),
                r.branch_id, r.medicine_id,
                format('low_stock:%s:%s', r.branch_id, r.medicine_id))
        ON CONFLICT (dedupe_key) WHERE status = 'open'
        DO UPDATE SET message = EXCLUDED.message, severity = EXCLUDED.severity;
        v_count := v_count + 1;
    END LOOP;

    RETURN v_count;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        BEGIN PERFORM cron.unschedule('meditrack_low_stock'); EXCEPTION WHEN OTHERS THEN NULL; END;
        PERFORM cron.schedule('meditrack_low_stock', '*/30 * * * *',
                              'SELECT inventory.fn_job_low_stock_check()');
        RAISE NOTICE 'Scheduled meditrack_low_stock every 30 minutes.';
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Could not schedule low stock check: %', SQLERRM;
END $$;
