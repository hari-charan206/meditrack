# MediTrack database

The rules live here: FEFO allocation, stock movement, expiry blocking, permissions,
limits, auditing and analytics are all database objects. The API and UI are thin
clients, so the same rules hold for psql, a script or any future application.

## Build

```bash
psql -h 127.0.0.1 -p 5433 -U postgres -f database/run_all.sql
```

`run_all.sql` creates the `meditrack` database, reconnects to it, then runs every
numbered file in order with `ON_ERROR_STOP on`. It is safe to re-run over an
existing database: tables and seeds are idempotent, functions and views are
replaced.

To start from scratch:

```bash
psql -h 127.0.0.1 -p 5433 -U postgres -d postgres -f database/drop_all.sql
psql -h 127.0.0.1 -p 5433 -U postgres -f database/run_all.sql
```

## Numbering

| Range | Folder | Contents |
|---|---|---|
| 000s | `00_setup/` | database, extensions, schemas, types |
| 010-100 | `01_tables/` | tables by module |
| 110-130 | `02_constraints_indexes/` | constraints, indexes, partitions |
| 210-280 | `03_views/` | views and materialized views |
| 310-450 | `04_functions_procedures/` | business logic |
| 510-600 | `05_triggers/` | automatic enforcement |
| 610-630 | `06_security/` | roles, RLS, column privileges |
| 710-750 | `07_scheduled_jobs/` | recurring jobs |
| 810-850 | `08_seed_data/` | roles, master data, demo data |
| 910-970 | `09_analytics_queries/` | reporting views |
| 1010-1050 | `10_tests/` | SQL tests |

## Invariants worth knowing

1. **`batches.qty_on_hand` is only changed by the ledger trigger.** Insert a
   signed row into `inventory.stock_ledger` (510 applies it, 540 blocks
   negatives). Nothing else may update the column.
2. **FEFO is the only allocation path.** `inventory.fn_fefo_allocate(...)` orders
   by expiry and splits across batches; `p_lock => true` row-locks them.
3. **Invoice numbers are gap-free**, from a locked counter row, not a sequence.
4. **A deny always beats a grant**, and a missing grant means denied.
5. **The audit log is append-only** and audit triggers never run on the audit schema.
6. **Expiry buckets are mutually exclusive**: expired, d30, d60, d90, safe.

## Requirements and limitations

- PostgreSQL 16. `pg_trgm` and `pgcrypto` are required; `pg_cron` is optional.
  Without `pg_cron`, the job *functions* still exist and are called by the backend
  scheduler, so behaviour is identical.
- `pg_cron` needs `shared_preload_libraries = 'pg_cron'` and a restart; the
  portable local build does not have it.
- Seed users share the password `Medi@123` and are for demonstration only.
