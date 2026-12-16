-- 520_trg_update_stock.sql
-- Batch lifecycle status, kept in step with quantity and dates:
--   active -> depleted   when stock reaches zero
--   active -> expired    when the expiry date has passed (nightly job also does this)
-- It no longer changes quantities; 510 owns that.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION inventory.tg_batch_status()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.qty_on_hand = 0 AND NEW.status = 'active' THEN
        NEW.status := 'depleted';
    ELSIF NEW.qty_on_hand > 0 AND NEW.status = 'depleted' THEN
        NEW.status := 'active';
    END IF;

    IF NEW.expiry_date < (now() AT TIME ZONE 'Asia/Kolkata')::date
       AND NEW.status = 'active' THEN
        NEW.status := 'expired';
    END IF;

    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_batch_status ON inventory.batches;
CREATE TRIGGER trg_batch_status
    BEFORE UPDATE OF qty_on_hand, status, expiry_date ON inventory.batches
    FOR EACH ROW EXECUTE FUNCTION inventory.tg_batch_status();
