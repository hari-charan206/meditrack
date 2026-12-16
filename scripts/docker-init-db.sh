#!/bin/bash
set -e

psql --username "$POSTGRES_USER" --dbname postgres \
  -v ON_ERROR_STOP=1 \
  -f /docker-entrypoint-initdb.d/database/run_all.sql
