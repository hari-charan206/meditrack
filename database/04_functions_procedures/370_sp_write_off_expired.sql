-- 370_sp_write_off_expired.sql
-- Writes off expired or damaged batches. The value at cost is checked against
-- the writeoff_value ceiling; above it the request is queued for a manager.
-- Only the ledger moves stock here as well.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION inventory.sp_write_off_expired(
    p_actor       uuid,
    p_batch_ids   bigint[],
    p_reason      text,
    p_approval_id bigint DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
    v_batch      record;
    v_value      numeric(14,2) := 0;
    v_total      numeric(14,2) := 0;
    v_approval   bigint;
    v_batch_ids  bigint[] := p_batch_ids;
    v_done       jsonb := '[]'::jsonb;
    v_branch     bigint;
    v_adj_id     bigint;
BEGIN
    IF p_batch_ids IS NULL OR array_length(p_batch_ids, 1) IS NULL THEN
        RAISE EXCEPTION 'Select at least one batch' USING ERRCODE = '22023';
    END IF;
    IF length(btrim(coalesce(p_reason, ''))) < 5 THEN
        RAISE EXCEPTION 'A write-off reason of at least 5 characters is required' USING ERRCODE = '22023';
    END IF;

    SELECT b.branch_id INTO v_branch FROM inventory.batches b WHERE b.batch_id = p_batch_ids[1];
    PERFORM auth.fn_require_permission('expiry_writeoff', 'create', v_branch, p_actor);

    -- Lock the batches, then price the write-off.
    PERFORM 1 FROM inventory.batches b
     WHERE b.batch_id = ANY (p_batch_ids) AND b.qty_on_hand > 0
     ORDER BY b.batch_id FOR UPDATE;

    SELECT coalesce(sum(b.qty_on_hand * b.cost_price), 0), count(*)
    INTO v_value, v_total
    FROM inventory.batches b
    WHERE b.batch_id = ANY (p_batch_ids) AND b.qty_on_hand > 0;

    IF v_total = 0 THEN
        RAISE EXCEPTION 'None of the selected batches holds stock' USING ERRCODE = '23514';
    END IF;

    v_approval := auth.fn_check_limit(
        p_actor, 'writeoff_value', v_value, 'write_off', v_branch,
        format('Write-off of %s across %s batch(es): %s', v_value, v_total, p_reason),
        jsonb_build_object('batch_ids', p_batch_ids, 'reason', p_reason), p_approval_id);

    IF v_approval IS NOT NULL AND p_approval_id IS NULL THEN
        RETURN jsonb_build_object('status', 'pending_approval', 'approval_id', v_approval,
            'message', format('A write-off of %s is above your limit and has been sent for approval.', v_value),
            'value', v_value);
    END IF;

    FOR v_batch IN
        SELECT * FROM inventory.batches b
        WHERE b.batch_id = ANY (p_batch_ids) AND b.qty_on_hand > 0
        ORDER BY b.batch_id
    LOOP
        INSERT INTO inventory.stock_adjustments (batch_id, qty_change, reason, value_amount, status,
                                                 created_by, approved_by, applied_at)
        VALUES (v_batch.batch_id, -v_batch.qty_on_hand, p_reason,
                round(v_batch.qty_on_hand * v_batch.cost_price, 2), 'approved',
                p_actor, CASE WHEN p_approval_id IS NOT NULL THEN p_actor END, now())
        RETURNING adjustment_id INTO v_adj_id;

        INSERT INTO inventory.stock_ledger (batch_id, medicine_id, branch_id, movement_type, qty_change,
                                            unit_cost, reference_type, reference_id, notes, created_by)
        VALUES (v_batch.batch_id, v_batch.medicine_id, v_batch.branch_id, 'write_off',
                -v_batch.qty_on_hand, v_batch.cost_price, 'adjustment', v_adj_id, p_reason, p_actor);

        UPDATE inventory.batches SET status = 'written_off' WHERE batch_id = v_batch.batch_id;

        v_done := v_done || jsonb_build_object('batch_id', v_batch.batch_id, 'batch_no', v_batch.batch_no,
                                               'qty', v_batch.qty_on_hand,
                                               'value', round(v_batch.qty_on_hand * v_batch.cost_price, 2));
    END LOOP;

    RETURN jsonb_build_object('status', 'completed', 'value', v_value, 'batches', v_done);
END $$;
