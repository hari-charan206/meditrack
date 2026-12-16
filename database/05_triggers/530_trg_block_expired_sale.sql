-- 530_trg_block_expired_sale.sql
-- Last line of defence: even if a client calls the tables directly, an expired,
-- quarantined or written-off batch cannot be sold, and a line cannot exceed the
-- stock actually on the batch at that moment.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION sales.tg_block_expired_sale()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    v_batch inventory.batches;
BEGIN
    SELECT * INTO v_batch FROM inventory.batches b WHERE b.batch_id = NEW.batch_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown batch %', NEW.batch_id USING ERRCODE = '23503';
    END IF;

    IF v_batch.expiry_date < NEW.sale_date THEN
        RAISE EXCEPTION 'Batch % expired on %; it cannot be sold', v_batch.batch_no, v_batch.expiry_date
            USING ERRCODE = '23514';
    END IF;

    IF v_batch.status <> 'active' THEN
        RAISE EXCEPTION 'Batch % is % and cannot be sold', v_batch.batch_no, v_batch.status
            USING ERRCODE = '23514';
    END IF;

    IF NEW.qty > v_batch.qty_on_hand THEN
        RAISE EXCEPTION 'Batch % holds % units; % requested', v_batch.batch_no, v_batch.qty_on_hand, NEW.qty
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_block_expired_sale ON sales.sale_items;
CREATE TRIGGER trg_block_expired_sale
    BEFORE INSERT ON sales.sale_items
    FOR EACH ROW EXECUTE FUNCTION sales.tg_block_expired_sale();
