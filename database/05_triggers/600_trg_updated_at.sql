-- 600_trg_updated_at.sql
-- One trigger function, attached to every table that owns an updated_at column.
-- Discovered from the catalogue rather than hard-coded, so a new table cannot
-- silently forget its timestamp.

\set ON_ERROR_STOP on

DO $$
DECLARE
    r record;
BEGIN
    FOR r IN
        SELECT c.table_schema, c.table_name
        FROM information_schema.columns c
        JOIN information_schema.tables t
          ON t.table_schema = c.table_schema AND t.table_name = c.table_name
        WHERE c.column_name = 'updated_at'
          AND t.table_type = 'BASE TABLE'
          AND c.table_schema IN ('auth', 'inventory', 'sales', 'audit')
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_updated_at ON %I.%I', r.table_schema, r.table_name);
        EXECUTE format(
            'CREATE TRIGGER trg_updated_at BEFORE UPDATE ON %I.%I
             FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
            r.table_schema, r.table_name);
    END LOOP;
END $$;
