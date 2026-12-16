-- 030_supplier_tables.sql
-- Suppliers, their contacts, and the temporal price list that the purchasing
-- reports and the "best price" lookup read from.

\set ON_ERROR_STOP on

CREATE TABLE inventory.suppliers (
    supplier_id    bigserial PRIMARY KEY,
    code           text NOT NULL UNIQUE,
    name           text NOT NULL,
    contact_person text,
    phone          text,
    email          text,
    address        text,
    gstin          text,
    lead_time_days integer NOT NULL DEFAULT 7 CHECK (lead_time_days >= 0),
    payment_terms  text,
    is_active      boolean NOT NULL DEFAULT true,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE inventory.supplier_contacts (
    contact_id  bigserial PRIMARY KEY,
    supplier_id bigint NOT NULL REFERENCES inventory.suppliers (supplier_id) ON DELETE CASCADE,
    name        text NOT NULL,
    role        text,
    phone       text,
    email       text,
    is_primary  boolean NOT NULL DEFAULT false
);

CREATE INDEX supplier_contacts_supplier_idx ON inventory.supplier_contacts (supplier_id);

-- Temporal price list: a price is true between valid_from and valid_to.
-- closed rows keep valid_to set, so history can answer "what did this cost in March".
CREATE TABLE inventory.supplier_prices (
    price_id    bigserial PRIMARY KEY,
    supplier_id bigint NOT NULL REFERENCES inventory.suppliers (supplier_id) ON DELETE CASCADE,
    medicine_id bigint NOT NULL REFERENCES inventory.medicines (medicine_id) ON DELETE CASCADE,
    price       public.money_amount NOT NULL,
    valid_from  date NOT NULL DEFAULT CURRENT_DATE,
    valid_to    date,
    created_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT supplier_price_window CHECK (valid_to IS NULL OR valid_to >= valid_from)
);

CREATE INDEX supplier_prices_lookup_idx
    ON inventory.supplier_prices (medicine_id, supplier_id, valid_from DESC);

-- Only one open price per supplier and medicine.
CREATE UNIQUE INDEX supplier_prices_one_open_idx
    ON inventory.supplier_prices (supplier_id, medicine_id)
    WHERE valid_to IS NULL;
