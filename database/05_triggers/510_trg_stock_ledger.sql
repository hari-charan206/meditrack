-- 510_trg_stock_ledger.sql
-- Perpetual inventory. This trigger is the ONLY thing that changes
-- batches.qty_on_hand: procedures and application code write a signed row into
-- stock_ledger, and the balance follows. That makes it impossible for the
-- balance to drift from the movement history.
--
-- Blueprint fix: the earlier plan had the ledger trigger, a "update stock"
-- trigger and the procedures all adjusting quantity, which double-counts every
-- movement. Here 510 applies the quantity, 520 maintains status, 540 guards the
-- negative case.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION inventory.tg_stock_ledger_apply()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = inventory, public
AS $$
DECLARE
    v_qty numeric;
BEGIN
    UPDATE inventory.batches b
       SET qty_on_hand = b.qty_on_hand + NEW.qty_change,
           qty_received = b.qty_received
                          + CASE WHEN NEW.movement_type = 'receipt' THEN NEW.qty_change ELSE 0 END,
           updated_at = now()
     WHERE b.batch_id = NEW.batch_id
    RETURNING b.qty_on_hand INTO v_qty;

    IF v_qty IS NULL THEN
        RAISE EXCEPTION 'Batch % does not exist', NEW.batch_id USING ERRCODE = '23503';
    END IF;

    IF v_qty < 0 THEN
        RAISE EXCEPTION 'Negative stock: batch % would fall to %', NEW.batch_id, v_qty
            USING ERRCODE = '23514';
    END IF;

    UPDATE inventory.stock_ledger l SET balance_after = v_qty WHERE l.ledger_id = NEW.ledger_id;

    RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_stock_ledger_apply ON inventory.stock_ledger;
CREATE TRIGGER trg_stock_ledger_apply
    AFTER INSERT ON inventory.stock_ledger
    FOR EACH ROW EXECUTE FUNCTION inventory.tg_stock_ledger_apply();

-- The ledger is append-only in practice: corrections are new rows.
CREATE OR REPLACE FUNCTION inventory.tg_ledger_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    -- The only permitted mutation is filling in balance_after, which the 510
    -- trigger does immediately after insert. Everything else is immutable.
    IF TG_OP = 'UPDATE'
       AND (to_jsonb(NEW) - 'balance_after') = (to_jsonb(OLD) - 'balance_after') THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Stock ledger rows cannot be changed; post a correcting movement instead'
        USING ERRCODE = '42501';
END $$;

DROP TRIGGER IF EXISTS trg_ledger_immutable ON inventory.stock_ledger;
CREATE TRIGGER trg_ledger_immutable
    BEFORE UPDATE OR DELETE ON inventory.stock_ledger
    FOR EACH ROW EXECUTE FUNCTION inventory.tg_ledger_immutable();
