-- 550_trg_enforce_access_limits.sql
-- Defence in depth for numeric limits. The dispense procedure already asks
-- auth.fn_check_limit(); this trigger catches a direct table write that skipped
-- it, and accepts the line only when a manager's approval was actually spent.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION sales.tg_enforce_access_limits()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    v_actor uuid := auth.current_user_id();
    v_limit numeric;
    v_approved boolean;
BEGIN
    -- Jobs, seeds and migrations run without a request actor and are trusted.
    IF v_actor IS NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.discount_pct > 0 THEN
        SELECT l.max_value INTO v_limit FROM auth.fn_limit(v_actor, 'discount_pct') l;

        IF v_limit IS NOT NULL AND NEW.discount_pct > v_limit THEN
            SELECT EXISTS (
                SELECT 1 FROM audit.approval_usage u
                WHERE u.used_by = v_actor
                  AND u.reference_type = 'discount'
                  AND u.used_at > now() - interval '15 minutes'
            ) INTO v_approved;

            IF NOT v_approved THEN
                RAISE EXCEPTION 'Discount of % percent exceeds your limit of % percent',
                    NEW.discount_pct, v_limit USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_enforce_access_limits ON sales.sale_items;
CREATE TRIGGER trg_enforce_access_limits
    BEFORE INSERT ON sales.sale_items
    FOR EACH ROW EXECUTE FUNCTION sales.tg_enforce_access_limits();
