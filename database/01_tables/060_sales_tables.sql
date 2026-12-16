-- 060_sales_tables.sql
-- Customers (patients), sales, sale items, payments, returns and price history.
--
-- Partitioning note (a blueprint fix): sales is declared PARTITION BY RANGE
-- here, not converted later in 130_partitions.sql. Converting an existing table
-- would require dropping the composite foreign key from sale_items. Because a
-- partitioned table cannot carry a plain global UNIQUE(invoice_no), global
-- invoice uniqueness is guaranteed by sales.invoice_registry, written by
-- sales.fn_invoice_number() in the same transaction as the sale.

\set ON_ERROR_STOP on

CREATE TABLE sales.customers (
    customer_id bigserial PRIMARY KEY,
    code        text UNIQUE,
    name        text NOT NULL,
    phone       text,
    email       text,
    date_of_birth date,
    gender      text CHECK (gender IN ('male', 'female', 'other')),
    address     text,
    branch_id   bigint REFERENCES inventory.branches (branch_id),
    is_patient  boolean NOT NULL DEFAULT true,
    notes       text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX customers_phone_idx ON sales.customers (phone);
CREATE INDEX customers_name_trgm_idx ON sales.customers USING gin (name gin_trgm_ops);

CREATE TABLE sales.sales (
    sale_id        bigserial,
    sale_date      date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date),
    branch_id      bigint NOT NULL REFERENCES inventory.branches (branch_id),
    invoice_no     text NOT NULL,
    customer_id    bigint REFERENCES sales.customers (customer_id),
    cashier_id     uuid NOT NULL,
    prescription_id bigint,                     -- FK added in 070
    subtotal       public.money_amount NOT NULL DEFAULT 0,
    discount_total public.money_amount NOT NULL DEFAULT 0,
    tax_total      public.money_amount NOT NULL DEFAULT 0,
    round_off      numeric(12,2) NOT NULL DEFAULT 0,
    total          public.money_amount NOT NULL DEFAULT 0,
    payment_status sales.payment_status NOT NULL DEFAULT 'paid',
    status         sales.sale_status NOT NULL DEFAULT 'completed',
    notes          text,
    request_id     text,
    created_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (sale_id, sale_date)
) PARTITION BY RANGE (sale_date);

CREATE INDEX sales_branch_date_idx ON sales.sales (branch_id, sale_date DESC);
CREATE INDEX sales_invoice_idx     ON sales.sales (invoice_no);
CREATE INDEX sales_customer_idx    ON sales.sales (customer_id, sale_date DESC);

-- Global invoice uniqueness across every monthly partition.
CREATE TABLE sales.invoice_registry (
    invoice_no text PRIMARY KEY,
    branch_id  bigint NOT NULL,
    fiscal_year integer NOT NULL,
    seq_no     integer NOT NULL,
    sale_id    bigint,
    sale_date  date,
    issued_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (branch_id, fiscal_year, seq_no)
);

-- Gap-free counter: the row is locked FOR UPDATE inside the sale transaction, so
-- numbers are handed out in commit order. (A SEQUENCE cannot do this: it burns a
-- number on every rollback, which is exactly the gap the blueprint rules out.)
CREATE TABLE sales.invoice_counters (
    branch_id  bigint NOT NULL REFERENCES inventory.branches (branch_id),
    fiscal_year integer NOT NULL,
    last_no    integer NOT NULL DEFAULT 0 CHECK (last_no >= 0),
    PRIMARY KEY (branch_id, fiscal_year)
);

CREATE TABLE sales.sale_items (
    sale_item_id  bigserial,
    sale_id       bigint NOT NULL,
    sale_date     date   NOT NULL,
    medicine_id   bigint NOT NULL REFERENCES inventory.medicines (medicine_id),
    batch_id      bigint NOT NULL REFERENCES inventory.batches (batch_id),
    qty           public.qty_amount NOT NULL CHECK (qty > 0),
    unit_price    public.money_amount NOT NULL,
    discount_pct  public.percent_amount NOT NULL DEFAULT 0,
    tax_rate      public.percent_amount NOT NULL DEFAULT 0,
    line_total    public.money_amount NOT NULL,
    cost_price    public.money_amount NOT NULL DEFAULT 0,  -- captured for margin reporting
    PRIMARY KEY (sale_item_id, sale_date),
    FOREIGN KEY (sale_id, sale_date) REFERENCES sales.sales (sale_id, sale_date) ON DELETE CASCADE
);

CREATE INDEX sale_items_sale_idx  ON sales.sale_items (sale_id);
CREATE INDEX sale_items_batch_idx ON sales.sale_items (batch_id);
CREATE INDEX sale_items_medicine_idx ON sales.sale_items (medicine_id, sale_date DESC);

CREATE TABLE sales.payments (
    payment_id bigserial,
    sale_id    bigint NOT NULL,
    sale_date  date   NOT NULL,
    mode       sales.payment_mode NOT NULL,
    amount     public.money_amount NOT NULL CHECK (amount >= 0),
    reference  text,
    paid_at    timestamptz NOT NULL DEFAULT now(),
    received_by uuid,
    PRIMARY KEY (payment_id, sale_date),
    FOREIGN KEY (sale_id, sale_date) REFERENCES sales.sales (sale_id, sale_date) ON DELETE CASCADE
);

CREATE TABLE sales.price_history (
    price_history_id bigserial PRIMARY KEY,
    medicine_id bigint NOT NULL REFERENCES inventory.medicines (medicine_id),
    branch_id   bigint REFERENCES inventory.branches (branch_id),
    old_mrp     public.money_amount,
    new_mrp     public.money_amount,
    old_cost    public.money_amount,
    new_cost    public.money_amount,
    changed_by  uuid,
    changed_at  timestamptz NOT NULL DEFAULT now()
);
