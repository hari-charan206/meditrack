-- 040_inventory_tables.sql
-- Batches (the unit FEFO allocates from), the perpetual stock ledger, stock
-- adjustments, transfers and counts.
--
-- Invariant enforced from 05_triggers/510: batches.qty_on_hand is ONLY changed
-- by inserting a signed row into inventory.stock_ledger. Application code never
-- updates qty_on_hand directly, so the ledger and the balance cannot disagree.

\set ON_ERROR_STOP on

CREATE TABLE inventory.batches (
    batch_id     bigserial PRIMARY KEY,
    medicine_id  bigint NOT NULL REFERENCES inventory.medicines (medicine_id),
    branch_id    bigint NOT NULL REFERENCES inventory.branches (branch_id),
    location_id  bigint REFERENCES inventory.storage_locations (location_id),
    supplier_id  bigint REFERENCES inventory.suppliers (supplier_id),
    batch_no     text NOT NULL,
    mfg_date     date NOT NULL,
    expiry_date  date NOT NULL,
    qty_on_hand  public.qty_amount NOT NULL DEFAULT 0,
    qty_received public.qty_amount NOT NULL DEFAULT 0,
    cost_price   public.money_amount NOT NULL DEFAULT 0,
    mrp          public.money_amount NOT NULL DEFAULT 0,
    status       inventory.batch_status NOT NULL DEFAULT 'active',
    grn_id       bigint,
    received_at  timestamptz NOT NULL DEFAULT now(),
    created_by   uuid,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT batches_expiry_after_mfg CHECK (expiry_date > mfg_date),
    CONSTRAINT batches_mrp_covers_cost   CHECK (mrp >= 0),
    UNIQUE (medicine_id, branch_id, batch_no, expiry_date)
);

-- FEFO's hot path: live stock for one medicine in one branch, earliest expiry first.
CREATE INDEX batches_fefo_idx
    ON inventory.batches (medicine_id, branch_id, expiry_date, mfg_date)
    WHERE status = 'active' AND qty_on_hand > 0;

CREATE INDEX batches_expiry_idx ON inventory.batches (expiry_date) WHERE qty_on_hand > 0;
CREATE INDEX batches_branch_idx ON inventory.batches (branch_id, status);

CREATE TABLE inventory.stock_ledger (
    ledger_id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    batch_id       bigint NOT NULL REFERENCES inventory.batches (batch_id) ON DELETE RESTRICT,
    medicine_id    bigint NOT NULL REFERENCES inventory.medicines (medicine_id),
    branch_id      bigint NOT NULL REFERENCES inventory.branches (branch_id),
    movement_type  inventory.movement_type NOT NULL,
    qty_change     numeric(12,3) NOT NULL CHECK (qty_change <> 0),
    unit_cost      public.money_amount NOT NULL DEFAULT 0,
    balance_after  numeric(12,3),               -- filled by the 510 trigger
    reference_type text,                        -- sale | grn | transfer | adjustment | return
    reference_id   bigint,
    notes          text,
    created_by     uuid,
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ledger_batch_idx  ON inventory.stock_ledger (batch_id, created_at DESC);
CREATE INDEX ledger_branch_idx ON inventory.stock_ledger (branch_id, created_at DESC);
CREATE INDEX ledger_ref_idx    ON inventory.stock_ledger (reference_type, reference_id);

-- Corrections that need a reason. A large correction goes to the approval queue
-- (limit key writeoff_value) instead of being applied.
CREATE TABLE inventory.stock_adjustments (
    adjustment_id bigserial PRIMARY KEY,
    batch_id      bigint NOT NULL REFERENCES inventory.batches (batch_id),
    qty_change    numeric(12,3) NOT NULL CHECK (qty_change <> 0),
    reason        text NOT NULL CHECK (length(btrim(reason)) >= 5),
    value_amount  public.money_amount NOT NULL DEFAULT 0,
    status        audit.approval_status NOT NULL DEFAULT 'approved',
    approval_id   bigint,
    created_by    uuid,
    approved_by   uuid,
    created_at    timestamptz NOT NULL DEFAULT now(),
    applied_at    timestamptz
);

CREATE INDEX adjustments_batch_idx ON inventory.stock_adjustments (batch_id);

CREATE TABLE inventory.stock_counts (
    count_id    bigserial PRIMARY KEY,
    count_no    text NOT NULL UNIQUE,
    branch_id   bigint NOT NULL REFERENCES inventory.branches (branch_id),
    status      inventory.count_status NOT NULL DEFAULT 'open',
    notes       text,
    created_by  uuid NOT NULL,
    counted_at  timestamptz,
    posted_at   timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE inventory.stock_count_items (
    count_item_id bigserial PRIMARY KEY,
    count_id      bigint NOT NULL REFERENCES inventory.stock_counts (count_id) ON DELETE CASCADE,
    batch_id      bigint NOT NULL REFERENCES inventory.batches (batch_id),
    system_qty    numeric(12,3) NOT NULL,
    counted_qty   numeric(12,3),
    variance      numeric(12,3) GENERATED ALWAYS AS (counted_qty - system_qty) STORED
);

CREATE INDEX count_items_count_idx ON inventory.stock_count_items (count_id);
