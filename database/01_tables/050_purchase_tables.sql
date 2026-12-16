-- 050_purchase_tables.sql
-- Purchase orders, goods receipt notes (the only way stock enters a branch) and
-- purchase returns. Separation of duties is enforced in the procedures: the
-- person who raised a PO cannot receive it.

\set ON_ERROR_STOP on

CREATE TABLE inventory.purchase_orders (
    po_id        bigserial PRIMARY KEY,
    po_no        text NOT NULL UNIQUE,
    supplier_id  bigint NOT NULL REFERENCES inventory.suppliers (supplier_id),
    branch_id    bigint NOT NULL REFERENCES inventory.branches (branch_id),
    status       inventory.po_status NOT NULL DEFAULT 'draft',
    total_value  public.money_amount NOT NULL DEFAULT 0,
    requested_by uuid NOT NULL,
    approved_by  uuid,
    expected_at  date,
    notes        text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    approved_at  timestamptz,
    updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX purchase_orders_branch_idx ON inventory.purchase_orders (branch_id, status);

CREATE TABLE inventory.purchase_order_items (
    po_item_id  bigserial PRIMARY KEY,
    po_id       bigint NOT NULL REFERENCES inventory.purchase_orders (po_id) ON DELETE CASCADE,
    medicine_id bigint NOT NULL REFERENCES inventory.medicines (medicine_id),
    qty_ordered public.qty_amount NOT NULL CHECK (qty_ordered > 0),
    qty_received public.qty_amount NOT NULL DEFAULT 0,
    unit_cost   public.money_amount NOT NULL
);

CREATE INDEX po_items_po_idx ON inventory.purchase_order_items (po_id);

CREATE TABLE inventory.goods_receipts (
    grn_id       bigserial PRIMARY KEY,
    grn_no       text NOT NULL UNIQUE,
    po_id        bigint REFERENCES inventory.purchase_orders (po_id),
    supplier_id  bigint NOT NULL REFERENCES inventory.suppliers (supplier_id),
    branch_id    bigint NOT NULL REFERENCES inventory.branches (branch_id),
    supplier_invoice_no text,
    supplier_invoice_date date,
    received_by  uuid NOT NULL,
    received_at  timestamptz NOT NULL DEFAULT now(),
    total_value  public.money_amount NOT NULL DEFAULT 0,
    notes        text
);

CREATE INDEX grn_branch_idx ON inventory.goods_receipts (branch_id, received_at DESC);

CREATE TABLE inventory.goods_receipt_items (
    grn_item_id bigserial PRIMARY KEY,
    grn_id      bigint NOT NULL REFERENCES inventory.goods_receipts (grn_id) ON DELETE CASCADE,
    po_item_id  bigint REFERENCES inventory.purchase_order_items (po_item_id),
    medicine_id bigint NOT NULL REFERENCES inventory.medicines (medicine_id),
    batch_id    bigint REFERENCES inventory.batches (batch_id),
    batch_no    text NOT NULL,
    mfg_date    date NOT NULL,
    expiry_date date NOT NULL,
    qty         public.qty_amount NOT NULL CHECK (qty > 0),
    cost_price  public.money_amount NOT NULL,
    mrp         public.money_amount NOT NULL,
    CONSTRAINT grn_item_expiry_after_mfg CHECK (expiry_date > mfg_date)
);

CREATE INDEX grn_items_grn_idx ON inventory.goods_receipt_items (grn_id);

-- Batch and GRN now reference each other; the FK is added once both exist.
ALTER TABLE inventory.batches
    ADD CONSTRAINT batches_grn_fk
    FOREIGN KEY (grn_id) REFERENCES inventory.goods_receipts (grn_id);

CREATE TABLE inventory.purchase_returns (
    purchase_return_id bigserial PRIMARY KEY,
    return_no   text NOT NULL UNIQUE,
    grn_id      bigint REFERENCES inventory.goods_receipts (grn_id),
    batch_id    bigint NOT NULL REFERENCES inventory.batches (batch_id),
    supplier_id bigint NOT NULL REFERENCES inventory.suppliers (supplier_id),
    qty         public.qty_amount NOT NULL CHECK (qty > 0),
    reason      text NOT NULL,
    status      sales.return_status NOT NULL DEFAULT 'pending',
    created_by  uuid NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
);
