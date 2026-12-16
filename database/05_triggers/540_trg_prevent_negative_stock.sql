-- 540_trg_prevent_negative_stock.sql
-- Any path that would take a batch below zero fails, including a direct UPDATE
-- from a reporting script. 510 catches the ledger path; this catches everything.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION inventory.tg_prevent_negative_stock()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.qty_on_hand < 0 THEN
        RAISE EXCEPTION 'Stock cannot go negative (batch %, attempted %)', NEW.batch_id, NEW.qty_on_hand
            USING ERRCODE = '23514';
    END IF;
    IF NEW.qty_received < NEW.qty_on_hand + 0 THEN
        -- receipts can be less than on-hand after a transfer-in; only guard nonsense
        NULL;
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_prevent_negative_stock ON inventory.batches;
CREATE TRIGGER trg_prevent_negative_stock
    BEFORE INSERT OR UPDATE OF qty_on_hand ON inventory.batches
    FOR EACH ROW EXECUTE FUNCTION inventory.tg_prevent_negative_stock();
