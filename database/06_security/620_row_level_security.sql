-- 620_row_level_security.sql
-- Branch isolation at the database level. Policies ask the same permission
-- resolver the API uses, with the branch of the row, so a cashier cannot read
-- another branch's sales even with a hand-written query.
--
-- The request's branch is set with
--     SET LOCAL app.branch_id = '3';
-- inside the same transaction as the query (see backend config/db.config.js).
-- Setting it on a pooled connection instead leaks one request's scope into the
-- next one.

\set ON_ERROR_STOP on

ALTER TABLE inventory.batches            ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.stock_ledger       ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.sales                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.sale_items             ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.customers              ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.prescriptions          ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS batches_branch_scope ON inventory.batches;
CREATE POLICY batches_branch_scope ON inventory.batches
    USING (auth.fn_has_permission(auth.current_user_id(), 'batches', 'view', branch_id))
    WITH CHECK (auth.fn_has_permission(auth.current_user_id(), 'batches', 'create', branch_id));

DROP POLICY IF EXISTS ledger_branch_scope ON inventory.stock_ledger;
CREATE POLICY ledger_branch_scope ON inventory.stock_ledger
    USING (auth.fn_has_permission(auth.current_user_id(), 'stock', 'view', branch_id))
    WITH CHECK (auth.fn_has_permission(auth.current_user_id(), 'stock', 'edit', branch_id));

DROP POLICY IF EXISTS sales_branch_scope ON sales.sales;
CREATE POLICY sales_branch_scope ON sales.sales
    USING (auth.fn_has_permission(auth.current_user_id(), 'sales', 'view', branch_id))
    WITH CHECK (auth.fn_has_permission(auth.current_user_id(), 'sales', 'create', branch_id));

DROP POLICY IF EXISTS sale_items_branch_scope ON sales.sale_items;
CREATE POLICY sale_items_branch_scope ON sales.sale_items
    USING (EXISTS (
        SELECT 1 FROM sales.sales s
        WHERE s.sale_id = sale_items.sale_id AND s.sale_date = sale_items.sale_date
          AND auth.fn_has_permission(auth.current_user_id(), 'sales', 'view', s.branch_id)
    ));

DROP POLICY IF EXISTS customers_branch_scope ON sales.customers;
CREATE POLICY customers_branch_scope ON sales.customers
    USING (branch_id IS NULL
           OR auth.fn_has_permission(auth.current_user_id(), 'customers', 'view', branch_id));

DROP POLICY IF EXISTS prescriptions_branch_scope ON sales.prescriptions;
CREATE POLICY prescriptions_branch_scope ON sales.prescriptions
    USING (auth.fn_has_permission(auth.current_user_id(), 'prescriptions', 'view', branch_id));

-- Owner bypasses RLS by default in PostgreSQL. The application role is NOT the
-- owner, so it is subject to these policies; the migration role is not.
