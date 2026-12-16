-- 070_prescription_tables.sql
-- Doctors, prescriptions, their items, and the optional OCR result.
-- A prescription is the patient record the safety checks are run against.

\set ON_ERROR_STOP on

CREATE TABLE sales.doctors (
    doctor_id      bigserial PRIMARY KEY,
    name           text NOT NULL,
    registration_no text UNIQUE,
    qualification  text,
    speciality     text,
    phone          text,
    hospital       text,
    is_active      boolean NOT NULL DEFAULT true,
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sales.prescriptions (
    prescription_id bigserial PRIMARY KEY,
    rx_no        text NOT NULL UNIQUE,
    customer_id  bigint NOT NULL REFERENCES sales.customers (customer_id),
    doctor_id    bigint REFERENCES sales.doctors (doctor_id),
    branch_id    bigint NOT NULL REFERENCES inventory.branches (branch_id),
    status       sales.prescription_status NOT NULL DEFAULT 'pending',
    diagnosis    text,
    notes        text,
    issued_on    date NOT NULL DEFAULT CURRENT_DATE,
    valid_until  date,
    verified_by  uuid,
    verified_at  timestamptz,
    created_by   uuid NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT prescription_validity CHECK (valid_until IS NULL OR valid_until >= issued_on)
);

CREATE INDEX prescriptions_customer_idx ON sales.prescriptions (customer_id, issued_on DESC);
CREATE INDEX prescriptions_branch_idx   ON sales.prescriptions (branch_id, status);

CREATE TABLE sales.prescription_items (
    rx_item_id      bigserial PRIMARY KEY,
    prescription_id bigint NOT NULL REFERENCES sales.prescriptions (prescription_id) ON DELETE CASCADE,
    medicine_id     bigint NOT NULL REFERENCES inventory.medicines (medicine_id),
    qty             public.qty_amount NOT NULL CHECK (qty > 0),
    dosage          text,
    duration_days   integer CHECK (duration_days > 0),
    is_substituted  boolean NOT NULL DEFAULT false,
    substituted_for bigint REFERENCES inventory.medicines (medicine_id)
);

CREATE INDEX rx_items_rx_idx ON sales.prescription_items (prescription_id);

CREATE TABLE sales.prescription_ocr (
    ocr_id          bigserial PRIMARY KEY,
    prescription_id bigint NOT NULL REFERENCES sales.prescriptions (prescription_id) ON DELETE CASCADE,
    raw_text        text,
    confidence      numeric(5,2) CHECK (confidence BETWEEN 0 AND 100),
    matched         jsonb,                 -- [{raw, medicine_id, score}]
    engine          text,
    created_at      timestamptz NOT NULL DEFAULT now()
);

-- Prescriptions are written after sales.sales, so add the link now.
ALTER TABLE sales.sales
    ADD CONSTRAINT sales_prescription_fk
    FOREIGN KEY (prescription_id) REFERENCES sales.prescriptions (prescription_id);

-- A prescription may only be dispensed against a paid sale; the safety checks
-- read this table when a restricted drug is billed.
CREATE TABLE sales.restricted_drug_register (
    register_id     bigserial PRIMARY KEY,
    sale_id         bigint,
    sale_date       date,
    medicine_id     bigint NOT NULL REFERENCES inventory.medicines (medicine_id),
    customer_id     bigint REFERENCES sales.customers (customer_id),
    prescription_id bigint REFERENCES sales.prescriptions (prescription_id),
    qty             public.qty_amount NOT NULL,
    prescriber_name text,
    verified_by     uuid NOT NULL,
    verified_at     timestamptz NOT NULL DEFAULT now(),
    notes           text
);
