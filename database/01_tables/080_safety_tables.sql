-- 080_safety_tables.sql
-- Drug-drug interactions, contraindications and patient allergies.
-- These are the tables auth-independent safety checks read from; a hit is
-- returned to the billing screen as a warning or, for contraindicated drugs,
-- a hard block.

\set ON_ERROR_STOP on

CREATE TABLE sales.drug_interactions (
    interaction_id bigserial PRIMARY KEY,
    medicine_a     bigint NOT NULL REFERENCES inventory.medicines (medicine_id) ON DELETE CASCADE,
    medicine_b     bigint NOT NULL REFERENCES inventory.medicines (medicine_id) ON DELETE CASCADE,
    severity       sales.interaction_severity NOT NULL,
    description    text NOT NULL,
    management     text,
    source         text,
    created_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT interaction_not_self CHECK (medicine_a <> medicine_b),
    -- store each pair once, smaller id first: the unique index then does the work
    CONSTRAINT interaction_pair_order CHECK (medicine_a < medicine_b),
    UNIQUE (medicine_a, medicine_b)
);

CREATE INDEX interactions_b_idx ON sales.drug_interactions (medicine_b);

-- Generic-level interactions catch every brand of the same molecule.
CREATE TABLE sales.generic_interactions (
    generic_interaction_id bigserial PRIMARY KEY,
    generic_a   bigint NOT NULL REFERENCES inventory.generic_names (generic_id) ON DELETE CASCADE,
    generic_b   bigint NOT NULL REFERENCES inventory.generic_names (generic_id) ON DELETE CASCADE,
    severity    sales.interaction_severity NOT NULL,
    description text NOT NULL,
    management  text,
    CONSTRAINT generic_interaction_order CHECK (generic_a < generic_b),
    UNIQUE (generic_a, generic_b)
);

CREATE TABLE sales.contraindications (
    contraindication_id bigserial PRIMARY KEY,
    medicine_id   bigint REFERENCES inventory.medicines (medicine_id) ON DELETE CASCADE,
    generic_id    bigint REFERENCES inventory.generic_names (generic_id) ON DELETE CASCADE,
    condition_code text NOT NULL,           -- pregnancy, renal_impairment, asthma, ...
    description   text NOT NULL,
    severity      sales.interaction_severity NOT NULL DEFAULT 'major',
    CONSTRAINT contraindication_one_target CHECK (num_nonnulls(medicine_id, generic_id) = 1)
);

-- Patient allergies. Linked to a customer (the patient record) at medicine or
-- generic level, so a brand switch does not hide a known allergy.
CREATE TABLE sales.patient_allergies (
    allergy_id  bigserial PRIMARY KEY,
    customer_id bigint NOT NULL REFERENCES sales.customers (customer_id) ON DELETE CASCADE,
    generic_id  bigint REFERENCES inventory.generic_names (generic_id) ON DELETE CASCADE,
    medicine_id bigint REFERENCES inventory.medicines (medicine_id) ON DELETE CASCADE,
    reaction    text NOT NULL,
    severity    sales.interaction_severity NOT NULL DEFAULT 'moderate',
    recorded_by uuid,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT allergy_one_target CHECK (num_nonnulls(generic_id, medicine_id) = 1)
);

CREATE INDEX patient_allergies_customer_idx ON sales.patient_allergies (customer_id);
