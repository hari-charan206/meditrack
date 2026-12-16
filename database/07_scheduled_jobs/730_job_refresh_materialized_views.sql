-- 730_job_refresh_materialized_views.sql
-- Refreshes the analytical snapshots and keeps a rolling window of partitions.
-- CONCURRENTLY needs a UNIQUE index (120_indexes.sql) and cannot run inside a
-- transaction block, so each refresh is its own statement; the fallback plain
-- REFRESH covers a view that has never been populated.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION audit.fn_job_refresh_views()
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
    v_count integer := 0;
BEGIN
    BEGIN
        REFRESH MATERIALIZED VIEW CONCURRENTLY sales.mv_daily_sales;
        v_count := v_count + 1;
    EXCEPTION WHEN OTHERS THEN
        BEGIN
            REFRESH MATERIALIZED VIEW sales.mv_daily_sales;
            v_count := v_count + 1;
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'mv_daily_sales refresh failed: %', SQLERRM;
        END;
    END;

    BEGIN
        REFRESH MATERIALIZED VIEW CONCURRENTLY sales.mv_abc_analysis;
        v_count := v_count + 1;
    EXCEPTION WHEN OTHERS THEN
        BEGIN
            REFRESH MATERIALIZED VIEW sales.mv_abc_analysis;
            v_count := v_count + 1;
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'mv_abc_analysis refresh failed: %', SQLERRM;
        END;
    END;

    BEGIN
        REFRESH MATERIALIZED VIEW CONCURRENTLY sales.mv_expiry_loss;
        v_count := v_count + 1;
    EXCEPTION WHEN OTHERS THEN
        BEGIN
            REFRESH MATERIALIZED VIEW sales.mv_expiry_loss;
            v_count := v_count + 1;
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'mv_expiry_loss refresh failed: %', SQLERRM;
        END;
    END;

    v_count := v_count + audit.fn_ensure_partitions(3);
    RETURN v_count;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        BEGIN PERFORM cron.unschedule('meditrack_refresh_views'); EXCEPTION WHEN OTHERS THEN NULL; END;
        PERFORM cron.schedule('meditrack_refresh_views', '15 2 * * *',
                              'SELECT audit.fn_job_refresh_views()');
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Could not schedule view refresh: %', SQLERRM;
END $$;
