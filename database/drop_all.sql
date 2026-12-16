-- drop_all.sql
-- Removes the database so run_all.sql can rebuild it cleanly.
-- Connect to the maintenance database first:
--   psql -h 127.0.0.1 -p 5433 -U postgres -d postgres -f database/drop_all.sql
--
-- The deployment roles are kept; they are cluster objects and harmless.

\set ON_ERROR_STOP on

SELECT format('DROP DATABASE IF EXISTS %I WITH (FORCE)', 'meditrack')
\gexec

\echo 'Dropped meditrack. Run run_all.sql to rebuild.'
