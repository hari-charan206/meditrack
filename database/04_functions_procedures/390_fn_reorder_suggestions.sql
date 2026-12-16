-- 390_fn_reorder_suggestions.sql
-- Reorder suggestions for one branch, with the suggested quantity and the
-- supplier who currently quotes the best open price.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION inventory.fn_reorder_suggestions(p_branch_id bigint)
RETURNS TABLE (
    medicine_id     bigint,
    sku             text,
    medicine_name   text,
    qty_on_hand     numeric,
    reorder_point   numeric,
    suggested_qty   numeric,
    shortfall_value numeric,
    days_to_expiry  integer,
    supplier_id     bigint,
    supplier_name   text,
    unit_cost       numeric
)
LANGUAGE sql
STABLE
AS $$
    SELECT
        v.medicine_id, v.sku, v.medicine_name, v.qty_on_hand, v.reorder_point,
        v.suggested_qty, v.shortfall_value, v.days_to_expiry,
        sp.supplier_id, s.name, sp.price
    FROM inventory.v_low_stock_reorder v
    LEFT JOIN LATERAL (
        SELECT pr.supplier_id, pr.price
        FROM inventory.supplier_prices pr
        WHERE pr.medicine_id = v.medicine_id AND pr.valid_to IS NULL
        ORDER BY pr.price ASC
        LIMIT 1
    ) sp ON true
    LEFT JOIN inventory.suppliers s ON s.supplier_id = sp.supplier_id
    WHERE v.branch_id = p_branch_id
    ORDER BY (v.reorder_point - v.qty_on_hand) DESC;
$$;

COMMENT ON FUNCTION inventory.fn_reorder_suggestions(bigint) IS
    'Reorder suggestions for a branch, with best current supplier price.';
