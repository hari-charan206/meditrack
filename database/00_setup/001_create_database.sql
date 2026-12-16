-- 001_create_database.sql
-- Creates the database. Safe to re-run: the CREATE is only issued when absent.
-- Run this as a superuser (the local initdb user or the docker POSTGRES_USER).

\set ON_ERROR_STOP on

SELECT format('CREATE DATABASE %I WITH ENCODING ''UTF8'' TEMPLATE template0', 'meditrack')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'meditrack')
\gexec

-- The pharmacy runs on Indian time; all date buckets and nightly jobs assume it.
ALTER DATABASE meditrack SET timezone TO 'Asia/Kolkata';
ALTER DATABASE meditrack SET "app.near_expiry_days" TO '30,60,90';
ALTER DATABASE meditrack SET "app.timezone" TO 'Asia/Kolkata';
