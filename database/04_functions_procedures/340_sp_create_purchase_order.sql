-- 340_sp_create_purchase_order.sql
-- Builds a purchase order from reorder suggestions, checking the order-value
-- ceiling and enforcing approval before stock is committed.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION inventory.sp_create_purchase_order(
    p_branch_id  bigint,
    p_supplier_id bigint,
    p_actor      uuid,
    p_items      jsonb,               -- [{medicine_id, qty_ordered, unit_cost}]
    p_expected_at date DEFAULT NULL,
    p_notes      text DEFAULT NULL,
    p_approval_id bigint DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
    v_total     numeric(14,2) := 0;
    v_po_id     bigint;
    v_po_no     text;
    v_item      record;
    v_approval  bigint;
    v_code      text;
BEGIN
    PERFORM auth.fn_require_permission('purchase_orders', 'create', p_branch_id, p_actor);

    IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'A purchase order needs at least one item' USING ERRCODE = '22023';
    END IF;

    SELECT coalesce(sum(x.qty_ordered * x.unit_cost), 0) INTO v_total
    FROM jsonb_to_recordset(p_items) AS x(medicine_id bigint, qty_ordered numeric, unit_cost numeric);

    v_approval := auth.fn_check_limit(
        p_actor, 'po_value', v_total, 'purchase_order', p_branch_id,
        format('Purchase order worth %s', v_total),
        jsonb_build_object('supplier_id', p_supplier_id, 'items', p_items), p_approval_id);

    IF v_approval IS NOT NULL AND p_approval_id IS NULL THEN
        RETURN jsonb_build_object('status', 'pending_approval', 'approval_id', v_approval,
            'message', format('An order of %s is above your limit and has been sent for approval.', v_total));
    END IF;

    SELECT b.code INTO v_code FROM inventory.branches b WHERE b.branch_id = p_branch_id;
    v_po_no := format('PO/%s/%s/%s', v_code, to_char(now(), 'YYYYMM'),
                      lpad(nextval('inventory.po_no_seq')::text, 4, '0'));

    INSERT INTO inventory.purchase_orders (po_no, supplier_id, branch_id, status, total_value,
                                           requested_by, expected_at, notes, approved_by, approved_at)
    VALUES (v_po_no, p_supplier_id, p_branch_id, 'approved', v_total, p_actor,
            p_expected_at, p_notes, NULL::uuid, NULL)
    RETURNING po_id INTO v_po_id;

    FOR v_item IN
        SELECT * FROM jsonb_to_recordset(p_items) AS x(
            medicine_id bigint, qty_ordered numeric, unit_cost numeric)
        WHERE x.qty_ordered > 0
    LOOP
        INSERT INTO inventory.purchase_order_items (po_id, medicine_id, qty_ordered, unit_cost)
        VALUES (v_po_id, v_item.medicine_id, v_item.qty_ordered, v_item.unit_cost);
    END LOOP;

    RETURN jsonb_build_object('status', 'completed', 'po_id', v_po_id, 'po_no', v_po_no, 'total_value', v_total);
END $$;
