-- 110_constraints.sql
-- Integrity rules that are not expressible inline, plus the partial unique
-- indexes that make "one limit / one field rule per owner" true.

\set ON_ERROR_STOP on

-- ---------------------------------------------------------------------------
-- Access control
-- ---------------------------------------------------------------------------
-- access_limits and field_visibility allow either a role or a user owner, so a
-- plain UNIQUE(role_id, user_id, key) would not fire: NULLs never conflict.
CREATE UNIQUE INDEX access_limits_role_key
    ON auth.access_limits (role_id, limit_key) WHERE role_id IS NOT NULL;

CREATE UNIQUE INDEX access_limits_user_key
    ON auth.access_limits (user_id, limit_key) WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX field_visibility_role_key
    ON auth.field_visibility (role_id, field_key) WHERE role_id IS NOT NULL;

CREATE UNIQUE INDEX field_visibility_user_key
    ON auth.field_visibility (user_id, field_key) WHERE user_id IS NOT NULL;

-- Active overrides are looked up on every permission check, so they need an
-- index. A partial predicate cannot use now(), and an override that both grants
-- and denies is resolved deterministically (deny wins) by the resolver, so a
-- plain index is enough here.
CREATE INDEX overrides_lookup_idx
    ON auth.user_permission_overrides (user_id, permission_id, ends_at);

-- ---------------------------------------------------------------------------
-- Inventory
-- ---------------------------------------------------------------------------
ALTER TABLE inventory.batches
    ADD CONSTRAINT batches_qty_non_negative CHECK (qty_on_hand >= 0),
    ADD CONSTRAINT batches_qty_received_positive CHECK (qty_received >= 0);

ALTER TABLE inventory.stock_ledger
    ADD CONSTRAINT ledger_reference_pair CHECK (
        (reference_type IS NULL AND reference_id IS NULL) OR reference_type IS NOT NULL
    );

-- ---------------------------------------------------------------------------
-- Sales
-- ---------------------------------------------------------------------------
ALTER TABLE sales.sales
    ADD CONSTRAINT sales_totals_consistent CHECK (
        total >= 0 AND subtotal >= 0 AND discount_total >= 0
        AND discount_total <= subtotal + tax_total
    ),
    ADD CONSTRAINT sales_invoice_format CHECK (invoice_no ~ '^INV/[A-Z0-9-]+/[0-9]{4}/[0-9]{6}$');

ALTER TABLE sales.sale_items
    ADD CONSTRAINT sale_items_discount_range CHECK (discount_pct BETWEEN 0 AND 100),
    ADD CONSTRAINT sale_items_line_total_non_negative CHECK (line_total >= 0);

ALTER TABLE sales.payments
    ADD CONSTRAINT payments_amount_positive CHECK (amount > 0);

-- ---------------------------------------------------------------------------
-- Safety
-- ---------------------------------------------------------------------------
ALTER TABLE sales.drug_interactions
    ADD CONSTRAINT interaction_description_length CHECK (length(btrim(description)) >= 5);

-- ---------------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------------
ALTER TABLE audit.audit_log
    ADD CONSTRAINT audit_log_changed_by_present CHECK (changed_by IS NOT NULL OR changed_by_name IS NOT NULL);
