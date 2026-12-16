-- 002_extensions.sql
-- Required extensions. pg_cron is optional: it needs shared_preload_libraries
-- and a restart, which the portable local build does not provide. Every job in
-- 07_scheduled_jobs/ is written so that it also works when pg_cron is absent
-- (the job is simply not scheduled, and can be run by the backend scheduler).

\set ON_ERROR_STOP on

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- crypt()/gen_salt() for legacy bcrypt seeds, digest(), pgp_sym_encrypt
CREATE EXTENSION IF NOT EXISTS pg_trgm;    -- trigram fuzzy search on medicine names

DO $$
BEGIN
    BEGIN
        CREATE EXTENSION IF NOT EXISTS pg_cron;
        RAISE NOTICE 'pg_cron enabled: nightly jobs will be scheduled.';
    EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'pg_cron unavailable (%): 07_scheduled_jobs/ will create callable procedures only.', SQLERRM;
    END;
END $$;

-- Useful for auditing: who is connected and through which application name.
COMMENT ON EXTENSION pg_trgm IS 'MediTrack fuzzy medicine search (GIN trigram indexes in 120_indexes.sql)';
