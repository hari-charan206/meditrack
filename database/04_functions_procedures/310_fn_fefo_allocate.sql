-- 310_fn_fefo_allocate.sql
-- First Expired, First Out allocation.
--
-- Chooses batches in earliest-expiry order and splits the requested quantity
-- across as many batches as needed. A bill for 25 units with 10 in the
-- March-2026 batch and 40 in the August-2026 batch takes 10 then 15.
--
-- p_lock = true takes FOR UPDATE on the candidate batches before allocating.
-- The dispense procedure passes true so two cashiers billing at the same moment
-- cannot both reserve the same units. Lock order (expiry, mfg, batch_id) is
-- identical for every caller, which is what prevents deadlocks.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION inventory.fn_fefo_allocate(
    p_medicine_id bigint,
    p_branch_id   bigint,
    p_qty         numeric,
    p_as_of       date    DEFAULT CURRENT_DATE,
    p_lock        boolean DEFAULT false
)
RETURNS TABLE (
    batch_id    bigint,
    batch_no    text,
    expiry_date date,
    qty_taken   public.qty_amount,
    unit_cost   public.money_amount,
    mrp         public.money_amount
)
LANGUAGE plpgsql
VOLATILE
AS $$
DECLARE
    v_available numeric;
BEGIN
    IF p_qty IS NULL OR p_qty <= 0 THEN
        RAISE EXCEPTION 'Requested quantity must be greater than zero' USING ERRCODE = '22023';
    END IF;

    -- Lock the same rows the query below will read, in the same order.
    IF p_lock THEN
        PERFORM 1
        FROM inventory.batches b
        WHERE b.medicine_id = p_medicine_id
          AND b.branch_id   = p_branch_id
          AND b.status      = 'active'
          AND b.qty_on_hand > 0
          AND b.expiry_date >= p_as_of
        ORDER BY b.expiry_date, b.mfg_date, b.batch_id
        FOR UPDATE;
    END IF;

    SELECT coalesce(sum(b.qty_on_hand), 0) INTO v_available
    FROM inventory.batches b
    WHERE b.medicine_id = p_medicine_id
      AND b.branch_id   = p_branch_id
      AND b.status      = 'active'
      AND b.qty_on_hand > 0
      AND b.expiry_date >= p_as_of;

    IF v_available < p_qty THEN
        RAISE EXCEPTION 'Insufficient stock for medicine %: requested %, available %',
            p_medicine_id, p_qty, v_available
            USING ERRCODE = '23514',
                  HINT = 'Only active batches that are not expired count towards availability.';
    END IF;

    RETURN QUERY
    WITH eligible AS (
        SELECT
            b.batch_id,
            b.batch_no,
            b.expiry_date,
            b.qty_on_hand,
            b.cost_price,
            b.mrp,
            sum(b.qty_on_hand) OVER (
                ORDER BY b.expiry_date, b.mfg_date, b.batch_id
                ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
            ) AS running_qty_before_this_batch
        FROM inventory.batches b
        WHERE b.medicine_id = p_medicine_id
          AND b.branch_id   = p_branch_id
          AND b.status      = 'active'
          AND b.qty_on_hand > 0
          AND b.expiry_date >= p_as_of
    )
    SELECT
        e.batch_id,
        e.batch_no,
        e.expiry_date,
        -- take everything this batch has, or just what is still missing
        least(e.qty_on_hand, p_qty - (e.running_qty_before_this_batch - e.qty_on_hand))::public.qty_amount AS qty_taken,
        e.cost_price,
        e.mrp
    FROM eligible e
    WHERE e.running_qty_before_this_batch - e.qty_on_hand < p_qty   -- skip batches beyond the need
    ORDER BY e.expiry_date, e.batch_no;
END $$;

COMMENT ON FUNCTION inventory.fn_fefo_allocate(bigint, bigint, numeric, date, boolean) IS
    'FEFO split of a requested quantity across active, unexpired batches; p_lock=true row-locks them.';
