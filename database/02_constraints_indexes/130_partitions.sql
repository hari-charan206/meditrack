-- 130_partitions.sql
-- Monthly range partitions for sales and audit data.
--
-- Two things the blueprint needed fixed and this file does:
--   * the tables are already declared PARTITION BY RANGE (060/100), so no
--     rebuild and no broken foreign keys;
--   * every partitioned table gets a DEFAULT partition. Without it, the first
--     sale in an uncreated month raises "no partition of relation found" and the
--     pharmacy cannot bill until someone notices.

\set ON_ERROR_STOP on

DO $$
DECLARE
    -- Only the sales header is range-partitioned. sale_items and payments are
    -- plain tables with a composite foreign key into it, which keeps their
    -- indexes small and their foreign keys simple.
    parent_tables text[] := ARRAY['sales.sales'];
    tbl   text;
    part  text;
    first_month date := date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::date - interval '6 months';
    last_month  date := date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::date + interval '12 months';
    m date;
BEGIN
    FOREACH tbl IN ARRAY parent_tables LOOP
        m := first_month;
        WHILE m <= last_month LOOP
            part := format('%s_y%sm%s', tbl, to_char(m, 'YYYY'), to_char(m, 'MM'));
            IF to_regclass(part) IS NULL THEN
                EXECUTE format(
                    'CREATE TABLE %s PARTITION OF %s FOR VALUES FROM (%L) TO (%L)',
                    part, tbl, m, (m + interval '1 month')::date
                );
            END IF;
            m := (m + interval '1 month')::date;
        END LOOP;

        part := tbl || '_default';
        IF to_regclass(part) IS NULL THEN
            EXECUTE format('CREATE TABLE %s PARTITION OF %s DEFAULT', part, tbl);
        END IF;
    END LOOP;
END $$;

-- Audit log partitions on changed_at (timestamptz).
DO $$
DECLARE
    m date;
    part text;
    first_month date := date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::date - interval '6 months';
    last_month  date := date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::date + interval '12 months';
BEGIN
    m := first_month;
    WHILE m <= last_month LOOP
        part := format('audit.audit_log_y%sm%s', to_char(m, 'YYYY'), to_char(m, 'MM'));
        IF to_regclass(part) IS NULL THEN
            EXECUTE format(
                'CREATE TABLE %s PARTITION OF audit.audit_log FOR VALUES FROM (%L) TO (%L)',
                part,
                m::timestamptz,
                ((m + interval '1 month')::date)::timestamptz
            );
        END IF;
        m := (m + interval '1 month')::date;
    END LOOP;

    IF to_regclass('audit.audit_log_default') IS NULL THEN
        EXECUTE 'CREATE TABLE audit.audit_log_default PARTITION OF audit.audit_log DEFAULT';
    END IF;
END $$;

-- Called by 07_scheduled_jobs/730 and by the backend at start-up, so the system
-- keeps a rolling window of future partitions without a deployment.
CREATE OR REPLACE FUNCTION audit.fn_ensure_partitions(p_months_ahead integer DEFAULT 3)
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
    created integer := 0;
    tbl text;
    m date;
    part text;
    base date := date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::date;
    stop date := date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::date + (p_months_ahead || ' months')::interval;
BEGIN
    FOREACH tbl IN ARRAY ARRAY['sales.sales'] LOOP
        m := base;
        WHILE m < stop LOOP
            part := format('%s_y%sm%s', tbl, to_char(m, 'YYYY'), to_char(m, 'MM'));
            IF to_regclass(part) IS NULL THEN
                -- The DEFAULT partition holds any rows for this month; moving them
                -- would need a detach. Report instead of failing the night job.
                BEGIN
                    EXECUTE format(
                        'CREATE TABLE %s PARTITION OF %s FOR VALUES FROM (%L) TO (%L)',
                        part, tbl, m, (m + interval '1 month')::date
                    );
                    created := created + 1;
                EXCEPTION WHEN OTHERS THEN
                    RAISE NOTICE 'partition % skipped: %', part, SQLERRM;
                END;
            END IF;
            m := (m + interval '1 month')::date;
        END LOOP;
    END LOOP;

    m := base;
    WHILE m < stop LOOP
        part := format('audit.audit_log_y%sm%s', to_char(m, 'YYYY'), to_char(m, 'MM'));
        IF to_regclass(part) IS NULL THEN
            BEGIN
                EXECUTE format(
                    'CREATE TABLE %s PARTITION OF audit.audit_log FOR VALUES FROM (%L) TO (%L)',
                    part, m::timestamptz, ((m + interval '1 month')::date)::timestamptz
                );
                created := created + 1;
            EXCEPTION WHEN OTHERS THEN
                RAISE NOTICE 'audit partition % skipped: %', part, SQLERRM;
            END;
        END IF;
        m := (m + interval '1 month')::date;
    END LOOP;

    RETURN created;
END $$;
