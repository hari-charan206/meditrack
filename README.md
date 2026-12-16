# MediTrack

**Pharmacy inventory, expiry and billing system where the database enforces the rules.**

MediTrack tracks medicines batch by batch, dispenses stock in FEFO order (First Expired, First Out), blocks expired sales, and keeps a full audit trail. The business rules live in PostgreSQL (functions, triggers, row-level security), so the API and UI are thin clients and the same rules hold for any tool that touches the database.

![MediTrack dashboard](docs/screenshots/dashboard.png)

> Add your screenshots to `docs/screenshots/` (dashboard, billing, expiry monitor) and keep the file names above.

## Quick start (Docker)

Requires Docker with Compose.

```bash
cp .env.example .env        # optional: set DB_PASSWORD and JWT_SECRET
docker compose up --build
```

| Service  | URL                     |
|----------|-------------------------|
| Web app  | http://localhost:8080   |
| API      | http://localhost:4000/api/health |
| Database | localhost:5432          |

On first start the database container builds the full schema and seed data by running `database/run_all.sql`.

**Demo logins** (password for all: `Medi@123`, demo only):

| Username      | Role                |
|---------------|---------------------|
| `admin`       | Admin               |
| `pharmacist`  | Pharmacist          |
| `cashier`     | Cashier             |
| `store`       | Store Manager       |
| `procurement` | Procurement Officer |

Change the seed passwords and `JWT_SECRET` before any real deployment.

## Architecture

```mermaid
flowchart LR
    U[Browser] -->|HTTP| W[React + Vite<br/>served by nginx :8080]
    W -->|/api proxy| A[Node + Express API :4000]
    A -->|SQL via pg| D[(PostgreSQL 16)]
    A --> J[Scheduler jobs<br/>expiry scan, low stock,<br/>view refresh, backups]
    J --> D
    D --> R[Functions, triggers,<br/>row-level security,<br/>views, audit log]
```

```
React UI  ->  Express API (auth, validation, rate limit)  ->  PostgreSQL
                                                              |- FEFO allocation
                                                              |- stock ledger + triggers
                                                              |- permissions + RLS
                                                              `- audit log
```

## Key design decisions

- **Database-first rules.** FEFO allocation, stock movement, expiry blocking, discount limits and permission checks are database objects, not application code.
- **Stock ledger.** `batches.qty_on_hand` changes only through a ledger trigger; negative stock is blocked by another trigger.
- **One-transaction billing.** `sales.sp_dispense_medicine` locks batches, runs safety and interaction checks, applies discount limits, assigns a gap-free invoice number and deducts stock. Any failure rolls everything back.
- **Deny beats grant.** Role permissions, per-user overrides, limits and column visibility are evaluated in the database. Row-level security and column privileges add a second layer.
- **Append-only audit log** for sensitive actions, including permission changes.
- **Explainable forecasting.** Demand forecast uses 7-day and 30-day moving averages and a trend, so a buyer can see why a number was suggested.

## Features

- Medicine catalogue with batches, barcode scanning and expiry buckets (expired, 30, 60, 90 days)
- Billing with FEFO batch splitting, interaction warnings, prescriptions and a restricted-drug register
- Purchase orders, approvals, goods receipt and supplier price tracking
- Reorder suggestions and demand forecast
- Stock adjustments and expired-stock write-off
- Reports: ABC analysis, expiry loss, stock turnover, supplier performance, FEFO compliance audit (CSV and PDF export)
- Users, roles, permissions, temporary access and audit log screens
- JWT auth with refresh, login lockout, rate limiting and Helmet headers

## Tech stack

| Layer    | Tech |
|----------|------|
| Frontend | React 18, React Router, Recharts, Vite |
| Backend  | Node 20+, Express, `pg`, JWT, PDFKit |
| Database | PostgreSQL 16 (`pg_trgm`, `pgcrypto`; `pg_cron` optional) |
| DevOps   | Docker Compose, nginx |

## Project structure

```
meditrack/
├── backend/        Express API (controllers, services, middleware, jobs)
├── frontend/       React app (pages, components, API client)
├── database/       Numbered SQL scripts, run by run_all.sql
│   ├── 01_tables  03_views  04_functions_procedures  05_triggers
│   ├── 06_security  07_scheduled_jobs  08_seed_data  09_analytics_queries
│   └── README.md   Build order and invariants
├── scripts/        Docker database init
└── docker-compose.yml
```

## Run without Docker

1. **Database** (PostgreSQL 16 with `pg_trgm` and `pgcrypto`):
   ```bash
   psql -U postgres -f database/run_all.sql
   ```
   To rebuild from scratch, run `database/drop_all.sql` first.
2. **Backend:**
   ```bash
   cd backend
   cp ../.env.example .env     # set DB_* and JWT_SECRET
   npm install
   npm run dev                 # http://localhost:4000
   ```
3. **Frontend:**
   ```bash
   cd frontend
   npm install
   npm run dev                 # http://localhost:5173, proxies /api to :4000
   ```

Without `pg_cron`, the backend scheduler runs the same job functions, so behaviour is identical.

## Database invariants

1. `batches.qty_on_hand` is changed only by the ledger trigger.
2. FEFO (`inventory.fn_fefo_allocate`) is the only allocation path.
3. Invoice numbers are gap-free, taken from a locked counter row.
4. A deny always beats a grant, and a missing grant means denied.
5. The audit log is append-only.
6. Expiry buckets never overlap.

More detail is in [`database/README.md`](database/README.md).

## Team

Built as a DBMS / SQL course project at SRM Institute of Science and Technology.

## License

Add a license of your choice (for example MIT) before publishing.
