-- 020_master_data_tables.sql
-- Branches, units, hierarchical categories, manufacturers, generic names,
-- medicines and storage locations.

\set ON_ERROR_STOP on

CREATE TABLE inventory.branches (
    branch_id   bigserial PRIMARY KEY,
    code        text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9-]{2,12}$'),
    name        text NOT NULL,
    address     text,
    phone       text,
    email       text,
    gstin       text,
    is_active   boolean NOT NULL DEFAULT true,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE inventory.units (
    unit_id    bigserial PRIMARY KEY,
    code       text NOT NULL UNIQUE,        -- TAB, CAP, ML, GM, STRIP, BOX
    name       text NOT NULL,
    is_base    boolean NOT NULL DEFAULT true -- base units are what stock is counted in
);

CREATE TABLE inventory.categories (
    category_id bigserial PRIMARY KEY,
    parent_id   bigint REFERENCES inventory.categories (category_id) ON DELETE RESTRICT,
    code        text NOT NULL UNIQUE,
    name        text NOT NULL,
    description text,
    is_active   boolean NOT NULL DEFAULT true,
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX categories_parent_idx ON inventory.categories (parent_id);

CREATE TABLE inventory.manufacturers (
    manufacturer_id bigserial PRIMARY KEY,
    name            text NOT NULL UNIQUE,
    country         text,
    is_active       boolean NOT NULL DEFAULT true
);

CREATE TABLE inventory.generic_names (
    generic_id  bigserial PRIMARY KEY,
    name        text NOT NULL UNIQUE,
    notes       text
);

CREATE TABLE inventory.medicines (
    medicine_id     bigserial PRIMARY KEY,
    sku             text NOT NULL UNIQUE,
    barcode         text UNIQUE,
    name            text NOT NULL,
    generic_id      bigint REFERENCES inventory.generic_names (generic_id),
    category_id     bigint REFERENCES inventory.categories (category_id),
    manufacturer_id bigint REFERENCES inventory.manufacturers (manufacturer_id),
    strength        text,                              -- 500 mg, 250 mg/5 ml
    dosage_form     text,                              -- tablet, syrup, injection
    schedule        inventory.drug_schedule NOT NULL DEFAULT 'none',
    base_unit_id    bigint REFERENCES inventory.units (unit_id),
    units_per_pack  numeric(10,3) NOT NULL DEFAULT 1 CHECK (units_per_pack > 0),
    reorder_point   public.qty_amount NOT NULL DEFAULT 0,
    reorder_qty     public.qty_amount NOT NULL DEFAULT 0,
    gst_rate        public.percent_amount NOT NULL DEFAULT 12,
    mrp             public.money_amount NOT NULL DEFAULT 0,  -- label MRP per unit; every batch inherits it
    hsn_code        text,
    storage_notes   text,                              -- cold chain, protect from light
    is_active       boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX medicines_name_trgm_idx ON inventory.medicines USING gin (name gin_trgm_ops);
CREATE INDEX medicines_active_idx    ON inventory.medicines (is_active) WHERE is_active;
CREATE INDEX medicines_generic_idx   ON inventory.medicines (generic_id);

CREATE TABLE inventory.storage_locations (
    location_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    branch_id   bigint NOT NULL REFERENCES inventory.branches (branch_id) ON DELETE CASCADE,
    code        text NOT NULL,
    name        text NOT NULL,
    kind        text NOT NULL DEFAULT 'shelf' CHECK (kind IN ('shelf', 'fridge', 'counter', 'quarantine', 'returns')),
    is_active   boolean NOT NULL DEFAULT true,
    UNIQUE (branch_id, code)
);

-- Deferred foreign keys: tables created before branches existed.
ALTER TABLE auth.users
    ADD CONSTRAINT users_primary_branch_fk
    FOREIGN KEY (primary_branch_id) REFERENCES inventory.branches (branch_id);

ALTER TABLE auth.user_branch_access
    ADD CONSTRAINT user_branch_access_branch_fk
    FOREIGN KEY (branch_id) REFERENCES inventory.branches (branch_id) ON DELETE CASCADE;
