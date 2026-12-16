-- 120_indexes.sql
-- Indexes that exist for measured queries: the FEFO hot path, expiry dashboards,
-- trigram search, covering indexes for lists, and the ledger report path.
-- 10_tests/1050_test_performance_explain.sql measures the effect of these.

\set ON_ERROR_STOP on

-- ---------------------------------------------------------------------------
-- FEFO and expiry
-- ---------------------------------------------------------------------------
-- Covering index: the allocator only needs these columns, so the sort and the
-- heap fetch both disappear from the plan.
CREATE INDEX IF NOT EXISTS batches_fefo_covering_idx
    ON inventory.batches (medicine_id, branch_id, expiry_date, mfg_date, batch_id)
    INCLUDE (qty_on_hand, cost_price, mrp)
    WHERE status = 'active' AND qty_on_hand > 0;

-- Expiry monitor: "everything dying in the next 90 days, worst first".
CREATE INDEX IF NOT EXISTS batches_near_expiry_idx
    ON inventory.batches (branch_id, expiry_date, medicine_id)
    WHERE qty_on_hand > 0 AND status IN ('active', 'quarantine');

-- ---------------------------------------------------------------------------
-- Search
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS medicines_barcode_idx ON inventory.medicines (barcode) WHERE barcode IS NOT NULL;
CREATE INDEX IF NOT EXISTS medicines_sku_trgm_idx ON inventory.medicines USING gin (sku gin_trgm_ops);

-- Fuzzy generic search for substitutes.
CREATE INDEX IF NOT EXISTS generic_names_trgm_idx
    ON inventory.generic_names USING gin (name gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Reporting
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS sale_items_date_medicine_idx
    ON sales.sale_items (sale_date, medicine_id) INCLUDE (qty, line_total, cost_price);

CREATE INDEX IF NOT EXISTS ledger_movement_idx
    ON inventory.stock_ledger (movement_type, created_at DESC);

-- Approval queue is read constantly and written rarely: partial index keeps it tiny.
CREATE INDEX IF NOT EXISTS approvals_open_idx
    ON audit.approval_requests (created_at DESC)
    WHERE status = 'pending';

-- Materialized views are created in 03_views/, which runs after this file, so
-- their UNIQUE indexes (required for REFRESH ... CONCURRENTLY) are created at
-- the end of each view file: 260, 270 and 280.
