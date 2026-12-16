-- 350_sp_receive_goods.sql
-- Posts a goods receipt note: validates dates, creates or reuses the batch,
-- moves stock through the ledger, updates the purchase order and enforces
-- separation of duties (the person who ordered cannot receive).

\set ON_ERROR_STOP on

CREATE SEQUENCE IF NOT EXISTS inventory.grn_no_seq;
CREATE SEQUENCE IF NOT EXISTS inventory.po_no_seq;

CREATE OR REPLACE FUNCTION inventory.sp_receive_goods(
    p_branch_id   bigint,
    p_supplier_id bigint,
    p_actor       uuid,
    p_items       jsonb,          -- [{medicine_id,batch_no,mfg_date,expiry_date,qty,cost_price,mrp,po_item_id}]
    p_po_id       bigint DEFAULT NULL,
    p_invoice_no  text   DEFAULT NULL,
    p_invoice_date date  DEFAULT NULL,
    p_notes       text   DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
    v_grn_id    bigint;
    v_grn_no    text;
    v_item      record;
    v_batch_id  bigint;
    v_total     numeric(14,2) := 0;
    v_po        inventory.purchase_orders;
    v_batches   jsonb := '[]'::jsonb;
    v_branch_code text;
    v_mrp       numeric;
BEGIN
    PERFORM auth.fn_require_permission('goods_receipt', 'create', p_branch_id, p_actor);

    IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'A goods receipt needs at least one item' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM inventory.suppliers s WHERE s.supplier_id = p_supplier_id) THEN
        RAISE EXCEPTION 'Unknown supplier %', p_supplier_id USING ERRCODE = '23503';
    END IF;

    IF p_po_id IS NOT NULL THEN
        SELECT * INTO v_po FROM inventory.purchase_orders po WHERE po.po_id = p_po_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Purchase order % not found', p_po_id USING ERRCODE = '23503';
        END IF;
        -- separation of duties
        IF v_po.requested_by = p_actor THEN
            RAISE EXCEPTION 'Separation of duties: you raised PO % and cannot receive it', v_po.po_no
                USING ERRCODE = '42501';
        END IF;
        IF v_po.status IN ('cancelled', 'received') THEN
            RAISE EXCEPTION 'Purchase order % is % and cannot be received', v_po.po_no, v_po.status USING ERRCODE = '23514';
        END IF;
        IF v_po.branch_id <> p_branch_id THEN
            RAISE EXCEPTION 'Purchase order % belongs to another branch', v_po.po_no USING ERRCODE = '42501';
        END IF;
    END IF;

    -- Reject anything already expired before a single row is written.
    IF EXISTS (
        SELECT 1 FROM jsonb_to_recordset(p_items) AS x(
            medicine_id bigint, batch_no text, mfg_date date, expiry_date date,
            qty numeric, cost_price numeric, mrp numeric, po_item_id bigint)
        WHERE x.expiry_date <= (now() AT TIME ZONE 'Asia/Kolkata')::date
    ) THEN
        RAISE EXCEPTION 'Cannot receive stock that is already expired' USING ERRCODE = '23514';
    END IF;

    SELECT b.code INTO v_branch_code FROM inventory.branches b WHERE b.branch_id = p_branch_id;
    v_grn_no := format('GRN/%s/%s', v_branch_code,
                       lpad(nextval('inventory.grn_no_seq')::text, 6, '0'));

    INSERT INTO inventory.goods_receipts (grn_no, po_id, supplier_id, branch_id, supplier_invoice_no,
                                          supplier_invoice_date, received_by, notes, total_value)
    VALUES (v_grn_no, p_po_id, p_supplier_id, p_branch_id, p_invoice_no,
            p_invoice_date, p_actor, p_notes, 0)
    RETURNING grn_id INTO v_grn_id;

    FOR v_item IN
        SELECT * FROM jsonb_to_recordset(p_items) AS x(
            medicine_id bigint, batch_no text, mfg_date date, expiry_date date,
            qty numeric, cost_price numeric, mrp numeric, po_item_id bigint)
        ORDER BY x.medicine_id
    LOOP
        IF v_item.qty IS NULL OR v_item.qty <= 0 THEN
            RAISE EXCEPTION 'Received quantity must be positive' USING ERRCODE = '22023';
        END IF;
        IF v_item.batch_no IS NULL OR btrim(v_item.batch_no) = '' THEN
            RAISE EXCEPTION 'Each received line needs a batch number' USING ERRCODE = '22023';
        END IF;
        IF v_item.mfg_date IS NULL OR v_item.expiry_date IS NULL THEN
            RAISE EXCEPTION 'Batch % needs a manufacture and expiry date', v_item.batch_no
                USING ERRCODE = '22023';
        END IF;
        IF v_item.expiry_date <= v_item.mfg_date THEN
            RAISE EXCEPTION 'Expiry must be after manufacture for batch %', v_item.batch_no USING ERRCODE = '23514';
        END IF;

        -- A receipt may omit MRP: fall back to the catalogue price, then to cost.
        SELECT coalesce(v_item.mrp, nullif(m.mrp, 0), v_item.cost_price, 0) INTO v_mrp
        FROM inventory.medicines m WHERE m.medicine_id = v_item.medicine_id;
        v_mrp := coalesce(v_mrp, v_item.cost_price, 0);
        IF v_mrp < coalesce(v_item.cost_price, 0) THEN
            RAISE EXCEPTION 'MRP % is below cost % for batch %', v_mrp, v_item.cost_price, v_item.batch_no
                USING ERRCODE = '23514';
        END IF;

        INSERT INTO inventory.goods_receipt_items (grn_id, po_item_id, medicine_id, batch_no,
                                                   mfg_date, expiry_date, qty, cost_price, mrp)
        VALUES (v_grn_id, v_item.po_item_id, v_item.medicine_id, v_item.batch_no,
                v_item.mfg_date, v_item.expiry_date, v_item.qty, v_item.cost_price, v_mrp);

        -- Reuse an identical batch (same number and expiry) instead of splitting stock.
        SELECT b.batch_id INTO v_batch_id
        FROM inventory.batches b
        WHERE b.medicine_id = v_item.medicine_id
          AND b.branch_id = p_branch_id
          AND b.batch_no = v_item.batch_no
          AND b.expiry_date = v_item.expiry_date;

        IF v_batch_id IS NULL AND EXISTS (
            SELECT 1 FROM inventory.batches b
             WHERE b.medicine_id = v_item.medicine_id
               AND b.branch_id = p_branch_id
               AND b.batch_no = v_item.batch_no
        ) THEN
            RAISE EXCEPTION 'Batch % already exists with a different expiry date', v_item.batch_no
                USING ERRCODE = '23505';
        END IF;

        IF v_batch_id IS NULL THEN
            INSERT INTO inventory.batches (medicine_id, branch_id, supplier_id, batch_no, mfg_date,
                                           expiry_date, qty_on_hand, qty_received, cost_price, mrp,
                                           status, grn_id, created_by)
            VALUES (v_item.medicine_id, p_branch_id, p_supplier_id, v_item.batch_no, v_item.mfg_date,
                    v_item.expiry_date, 0, 0, v_item.cost_price, v_mrp,
                    'active', v_grn_id, p_actor)
            RETURNING batch_id INTO v_batch_id;
        ELSE
            UPDATE inventory.batches b
               SET cost_price = v_item.cost_price,
                   mrp = v_mrp,
                   status = CASE WHEN b.status = 'written_off' THEN 'active' ELSE b.status END
             WHERE b.batch_id = v_batch_id;
        END IF;

        UPDATE inventory.goods_receipt_items
           SET batch_id = v_batch_id
         WHERE grn_id = v_grn_id AND batch_no = v_item.batch_no AND medicine_id = v_item.medicine_id;

        INSERT INTO inventory.stock_ledger (batch_id, medicine_id, branch_id, movement_type, qty_change,
                                            unit_cost, reference_type, reference_id, created_by)
        VALUES (v_batch_id, v_item.medicine_id, p_branch_id, 'receipt', v_item.qty,
                v_item.cost_price, 'grn', v_grn_id, p_actor);

        IF v_item.po_item_id IS NOT NULL THEN
            UPDATE inventory.purchase_order_items poi
               SET qty_received = poi.qty_received + v_item.qty
             WHERE poi.po_item_id = v_item.po_item_id;
        END IF;

        v_total := v_total + round(v_item.qty * v_item.cost_price, 2);
        v_batches := v_batches || jsonb_build_object('batch_id', v_batch_id, 'batch_no', v_item.batch_no,
                                                     'medicine_id', v_item.medicine_id, 'qty', v_item.qty);
    END LOOP;

    UPDATE inventory.goods_receipts SET total_value = v_total WHERE grn_id = v_grn_id;

    IF p_po_id IS NOT NULL THEN
        UPDATE inventory.purchase_orders po
           SET status = CASE
                   WHEN NOT EXISTS (SELECT 1 FROM inventory.purchase_order_items poi
                                     WHERE poi.po_id = p_po_id AND poi.qty_received < poi.qty_ordered)
                        THEN 'received'::inventory.po_status
                   ELSE 'partially_received'::inventory.po_status
               END
         WHERE po.po_id = p_po_id;
    END IF;

    RETURN jsonb_build_object('status', 'completed', 'grn_id', v_grn_id, 'grn_no', v_grn_no,
                              'total_value', v_total, 'batches', v_batches);
END $$;
