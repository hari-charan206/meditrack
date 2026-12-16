-- 320_sp_dispense_medicine.sql
-- The billing transaction: FEFO allocation with row locks, safety checks,
-- discount limits, gap-free invoice number, stock deduction through the ledger,
-- payment, and the restricted-drug register.
--
-- Everything happens in one transaction. If any step fails, no stock moves, no
-- invoice number is consumed (the counter rolls back with the transaction) and
-- no partial bill exists.
--
-- Returns:
--   {"status":"completed", "sale_id":..., "invoice_no":..., "total":..., ...}
--   {"status":"pending_approval", "approval_id":..., "message":...}
--     -> the discount exceeded the cashier's limit and was queued instead of
--        being written; nothing else was saved.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION sales.sp_dispense_medicine(
    p_branch_id       bigint,
    p_cashier_id      uuid,
    p_items           jsonb,
    p_customer_id     bigint DEFAULT NULL,
    p_payment_mode    sales.payment_mode DEFAULT 'cash',
    p_prescription_id bigint DEFAULT NULL,
    p_notes           text DEFAULT NULL,
    p_approval_id     bigint DEFAULT NULL,
    p_request_id      text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
    v_sale_date     date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
    v_invoice_no    text;
    v_sale_id       bigint;
    v_subtotal      numeric(12,2) := 0;
    v_discount      numeric(12,2) := 0;
    v_tax           numeric(12,2) := 0;
    v_total         numeric(12,2) := 0;
    v_max_discount  numeric(5,2)  := 0;
    v_approval_id   bigint;
    v_safety        jsonb;
    v_warnings      jsonb := '[]'::jsonb;
    v_lines         jsonb := '[]'::jsonb;
    v_restricted    jsonb := '[]'::jsonb;
    v_item          record;
    v_alloc         record;
    v_med           record;
    v_gross         numeric(12,2);
    v_line_disc     numeric(12,2);
    v_line_tax      numeric(12,2);
    v_line_total    numeric(12,2);
    v_short         text;
    v_line          jsonb;
    v_payment_status sales.payment_status;
    v_prescription  sales.prescriptions;
    v_rx_count      integer;
BEGIN
    -- 1. Authorization. The actor comes from the verified token, never the body.
    PERFORM auth.fn_require_permission('sales', 'create', p_branch_id, p_cashier_id);

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'A bill needs at least one item' USING ERRCODE = '22023';
    END IF;

    -- 2. Validate the request before touching stock.
    IF EXISTS (
        SELECT 1 FROM jsonb_to_recordset(p_items) AS x(medicine_id bigint, qty numeric, discount_pct numeric)
        WHERE x.medicine_id IS NULL OR x.qty IS NULL OR x.qty <= 0
    ) THEN
        RAISE EXCEPTION 'Each item needs a medicine_id and a positive qty' USING ERRCODE = '22023';
    END IF;

    SELECT string_agg(format('%s (need %s, have %s)', m.name, x.qty, coalesce(a.available, 0)), '; ')
    INTO v_short
    FROM jsonb_to_recordset(p_items) AS x(medicine_id bigint, qty numeric, discount_pct numeric)
    JOIN inventory.medicines m ON m.medicine_id = x.medicine_id
    LEFT JOIN LATERAL (
        SELECT sum(b.qty_on_hand) AS available
        FROM inventory.batches b
        WHERE b.medicine_id = x.medicine_id
          AND b.branch_id = p_branch_id
          AND b.status = 'active'
          AND b.qty_on_hand > 0
          AND b.expiry_date >= v_sale_date
    ) a ON true
    WHERE coalesce(a.available, 0) < x.qty;

    IF v_short IS NOT NULL THEN
        RAISE EXCEPTION 'Insufficient stock: %', v_short
            USING ERRCODE = '23514',
                  HINT = 'Expired and quarantined batches do not count towards availability.';
    END IF;

    -- 3. Patient safety.
    SELECT sales.fn_check_interactions(
               p_customer_id,
               (SELECT array_agg(x.medicine_id)
                  FROM jsonb_to_recordset(p_items) AS x(medicine_id bigint, qty numeric, discount_pct numeric))
           ) INTO v_safety;

    IF coalesce((v_safety ->> 'blocked')::boolean, false) THEN
        RAISE EXCEPTION 'Sale blocked: %', coalesce(v_safety ->> 'blocked_reason', 'unsafe medicine combination')
            USING ERRCODE = '23514', DETAIL = v_safety::text;
    END IF;
    v_warnings := coalesce(v_safety -> 'warnings', '[]'::jsonb);

    -- 4. Discount ceiling.
    SELECT coalesce(max(x.discount_pct), 0) INTO v_max_discount
    FROM jsonb_to_recordset(p_items) AS x(medicine_id bigint, qty numeric, discount_pct numeric);

    v_approval_id := auth.fn_check_limit(
        p_cashier_id, 'discount_pct', v_max_discount, 'discount', p_branch_id,
        format('Discount of %s%% requested on a bill at branch %s', v_max_discount, p_branch_id),
        jsonb_build_object('items', p_items, 'customer_id', p_customer_id),
        p_approval_id
    );

    -- Queued for approval: stop here, write nothing, report the request id.
    IF v_approval_id IS NOT NULL AND p_approval_id IS NULL THEN
        RETURN jsonb_build_object(
            'status', 'pending_approval',
            'approval_id', v_approval_id,
            'message', format('A %s%% discount is above your limit and has been sent for approval.', v_max_discount)
        );
    END IF;

    -- 5. Prescription checks for controlled medicines.
    SELECT count(*) INTO v_rx_count
    FROM jsonb_to_recordset(p_items) AS x(medicine_id bigint, qty numeric, discount_pct numeric)
    JOIN inventory.medicines m ON m.medicine_id = x.medicine_id
    WHERE m.schedule IN ('H1', 'X');

    IF v_rx_count > 0 THEN
        IF p_prescription_id IS NULL THEN
            RAISE EXCEPTION 'A prescription is required for scheduled medicines on this bill'
                USING ERRCODE = '23514';
        END IF;
        SELECT * INTO v_prescription FROM sales.prescriptions p WHERE p.prescription_id = p_prescription_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Prescription % not found', p_prescription_id USING ERRCODE = '23503';
        END IF;
        IF v_prescription.status NOT IN ('verified', 'dispensed') THEN
            RAISE EXCEPTION 'Prescription % must be verified by a pharmacist before dispensing', p_prescription_id
                USING ERRCODE = '23514';
        END IF;
        IF p_customer_id IS NOT NULL AND v_prescription.customer_id <> p_customer_id THEN
            RAISE EXCEPTION 'Prescription % belongs to a different patient', p_prescription_id USING ERRCODE = '23514';
        END IF;
    END IF;

    -- 6. Allocate and price. Locks are taken here and held until commit.
    FOR v_item IN
        SELECT x.medicine_id, x.qty, coalesce(x.discount_pct, 0) AS discount_pct
        FROM jsonb_to_recordset(p_items) AS x(medicine_id bigint, qty numeric, discount_pct numeric)
        ORDER BY x.medicine_id      -- consistent lock order across concurrent bills
    LOOP
        SELECT m.name, m.gst_rate, m.schedule INTO v_med
        FROM inventory.medicines m WHERE m.medicine_id = v_item.medicine_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Unknown medicine %', v_item.medicine_id USING ERRCODE = '23503';
        END IF;

        IF v_item.discount_pct > 100 OR v_item.discount_pct < 0 THEN
            RAISE EXCEPTION 'Discount must be between 0 and 100 percent' USING ERRCODE = '22023';
        END IF;

        FOR v_alloc IN
            SELECT * FROM inventory.fn_fefo_allocate(v_item.medicine_id, p_branch_id, v_item.qty, v_sale_date, true)
        LOOP
            v_gross      := round(v_alloc.qty_taken * v_alloc.mrp, 2);
            v_line_disc  := round(v_gross * v_item.discount_pct / 100.0, 2);
            v_line_tax   := round((v_gross - v_line_disc) * v_med.gst_rate / 100.0, 2);
            v_line_total := v_gross - v_line_disc + v_line_tax;

            v_subtotal := v_subtotal + v_gross;
            v_discount := v_discount + v_line_disc;
            v_tax      := v_tax + v_line_tax;
            v_total    := v_total + v_line_total;

            v_lines := v_lines || jsonb_build_object(
                'medicine_id', v_item.medicine_id,
                'medicine_name', v_med.name,
                'batch_id', v_alloc.batch_id,
                'batch_no', v_alloc.batch_no,
                'expiry_date', v_alloc.expiry_date,
                'qty', v_alloc.qty_taken,
                'unit_price', v_alloc.mrp,
                'discount_pct', v_item.discount_pct,
                'tax_rate', v_med.gst_rate,
                'line_total', v_line_total,
                'cost_price', v_alloc.unit_cost
            );

            IF v_med.schedule IN ('H1', 'X') THEN
                v_restricted := v_restricted || jsonb_build_object(
                    'medicine_id', v_item.medicine_id,
                    'qty', v_alloc.qty_taken,
                    'schedule', v_med.schedule
                );
            END IF;
        END LOOP;
    END LOOP;

    v_invoice_no := sales.fn_invoice_number(p_branch_id, v_sale_date);
    v_payment_status := CASE WHEN p_payment_mode = 'credit' THEN 'unpaid'::sales.payment_status
                             ELSE 'paid'::sales.payment_status END;

    INSERT INTO sales.sales (
        sale_date, branch_id, invoice_no, customer_id, cashier_id, prescription_id,
        subtotal, discount_total, tax_total, round_off, total,
        payment_status, status, notes, request_id
    ) VALUES (
        v_sale_date, p_branch_id, v_invoice_no, p_customer_id, p_cashier_id, p_prescription_id,
        v_subtotal, v_discount, v_tax, 0, v_total,
        v_payment_status, 'completed', p_notes, p_request_id
    ) RETURNING sale_id INTO v_sale_id;

    -- Items and the ledger. The ledger trigger is the only thing that moves
    -- qty_on_hand, so the balance can never disagree with the movement history.
    FOR v_line IN SELECT * FROM jsonb_array_elements(v_lines) LOOP
        INSERT INTO sales.sale_items (
            sale_id, sale_date, medicine_id, batch_id, qty, unit_price,
            discount_pct, tax_rate, line_total, cost_price
        ) VALUES (
            v_sale_id, v_sale_date,
            (v_line ->> 'medicine_id')::bigint,
            (v_line ->> 'batch_id')::bigint,
            (v_line ->> 'qty')::numeric,
            (v_line ->> 'unit_price')::numeric,
            (v_line ->> 'discount_pct')::numeric,
            (v_line ->> 'tax_rate')::numeric,
            (v_line ->> 'line_total')::numeric,
            (v_line ->> 'cost_price')::numeric
        );

        INSERT INTO inventory.stock_ledger (
            batch_id, medicine_id, branch_id, movement_type, qty_change,
            unit_cost, reference_type, reference_id, created_by
        ) VALUES (
            (v_line ->> 'batch_id')::bigint,
            (v_line ->> 'medicine_id')::bigint,
            p_branch_id,
            'sale',
            -(v_line ->> 'qty')::numeric,
            (v_line ->> 'cost_price')::numeric,
            'sale', v_sale_id, p_cashier_id
        );
    END LOOP;

    IF p_payment_mode <> 'credit' THEN
        INSERT INTO sales.payments (sale_id, sale_date, mode, amount, received_by)
        VALUES (v_sale_id, v_sale_date, p_payment_mode, v_total, p_cashier_id);
    END IF;

    UPDATE sales.invoice_registry
       SET sale_id = v_sale_id, sale_date = v_sale_date
     WHERE invoice_no = v_invoice_no;

    FOR v_line IN SELECT * FROM jsonb_array_elements(v_restricted) LOOP
        INSERT INTO sales.restricted_drug_register (
            sale_id, sale_date, medicine_id, customer_id, prescription_id, qty, verified_by
        ) VALUES (
            v_sale_id, v_sale_date,
            (v_line ->> 'medicine_id')::bigint,
            p_customer_id, p_prescription_id,
            (v_line ->> 'qty')::numeric,
            p_cashier_id
        );
    END LOOP;

    -- Keep the stat snapshots honest: the dashboard reads the materialized view,
    -- so a sale should be visible immediately rather than after the night job.
    BEGIN
        REFRESH MATERIALIZED VIEW CONCURRENTLY sales.mv_daily_sales;
    EXCEPTION WHEN OTHERS THEN
        -- An unpopulated view cannot be refreshed CONCURRENTLY; never fail a sale for stats.
        RAISE NOTICE 'mv_daily_sales refresh skipped: %', SQLERRM;
    END;

    RETURN jsonb_build_object(
        'status', 'completed',
        'sale_id', v_sale_id,
        'sale_date', v_sale_date,
        'invoice_no', v_invoice_no,
        'branch_id', p_branch_id,
        'customer_id', p_customer_id,
        'subtotal', v_subtotal,
        'discount_total', v_discount,
        'tax_total', v_tax,
        'total', v_total,
        'payment_mode', p_payment_mode,
        'payment_status', v_payment_status,
        'items', v_lines,
        'warnings', v_warnings,
        'restricted_drugs', v_restricted
    );
END $$;

COMMENT ON FUNCTION sales.sp_dispense_medicine(bigint, uuid, jsonb, bigint, sales.payment_mode, bigint, text, bigint, text) IS
    'Transactional FEFO sale: locks batches, checks safety and limits, issues a gap-free invoice, writes the ledger.';
