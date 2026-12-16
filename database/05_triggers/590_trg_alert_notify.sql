-- 590_trg_alert_notify.sql
-- Raises alerts as stock moves and pushes them to the backend through
-- LISTEN/NOTIFY. The trigger name starts with zz_ so it runs after
-- trg_stock_ledger_apply and sees the post-movement balance.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION inventory.tg_alert_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = inventory, public
AS $$
DECLARE
    v_med        inventory.medicines;
    v_balance    numeric;
    v_alert_id   bigint;
    v_min_expiry date;
    v_days       integer;
BEGIN
    IF NEW.movement_type NOT IN ('sale', 'adjustment', 'write_off', 'transfer_out') THEN
        RETURN NULL;
    END IF;

    SELECT * INTO v_med FROM inventory.medicines m WHERE m.medicine_id = NEW.medicine_id;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    SELECT coalesce(sum(b.qty_on_hand), 0), min(b.expiry_date) FILTER (WHERE b.qty_on_hand > 0)
    INTO v_balance, v_min_expiry
    FROM inventory.batches b
    WHERE b.medicine_id = NEW.medicine_id
      AND b.branch_id = NEW.branch_id
      AND b.status IN ('active', 'quarantine');

    -- Low stock: one open alert per branch and medicine.
    IF v_balance <= v_med.reorder_point THEN
        INSERT INTO inventory.alerts (rule_key, severity, title, message, branch_id,
                                      medicine_id, batch_id, dedupe_key)
        VALUES ('low_stock',
                CASE WHEN v_balance = 0 THEN 'critical'::inventory.alert_severity
                     ELSE 'warning'::inventory.alert_severity END,
                format('Low stock: %s', v_med.name),
                format('%s is at %s units in this branch (reorder point %s).',
                       v_med.name, v_balance, v_med.reorder_point),
                NEW.branch_id, NEW.medicine_id, NEW.batch_id,
                format('low_stock:%s:%s', NEW.branch_id, NEW.medicine_id))
        ON CONFLICT (dedupe_key) WHERE status = 'open'
        DO UPDATE SET message = EXCLUDED.message, severity = EXCLUDED.severity
        RETURNING alert_id INTO v_alert_id;

        PERFORM pg_notify('meditrack_alerts', json_build_object(
            'alert_id', v_alert_id, 'type', 'low_stock', 'branch_id', NEW.branch_id,
            'medicine_id', NEW.medicine_id, 'balance', v_balance)::text);

        -- recipient is a mailbox, not a supplier: in-app alerts land in the
        -- branch inbox so the queue row always has a valid recipient.
        INSERT INTO inventory.notification_queue (channel, recipient, subject, body, alert_id)
        VALUES ('in_app', format('branch-%s-inbox', NEW.branch_id), 'Low stock',
                format('%s low stock alert', v_med.name), v_alert_id);
    END IF;

    -- Near expiry: warn when the earliest live batch is inside 30 days.
    IF v_min_expiry IS NOT NULL THEN
        v_days := v_min_expiry - CURRENT_DATE;
        IF v_days BETWEEN 0 AND 30 THEN
            INSERT INTO inventory.alerts (rule_key, severity, title, message, branch_id,
                                          medicine_id, batch_id, dedupe_key)
            VALUES ('near_expiry',
                    CASE WHEN v_days <= 7 THEN 'critical'::inventory.alert_severity
                         ELSE 'warning'::inventory.alert_severity END,
                    format('Expiring in %s days: %s', v_days, v_med.name),
                    format('%s expires on %s.', v_med.name, v_min_expiry),
                    NEW.branch_id, NEW.medicine_id, NEW.batch_id,
                    format('near_expiry:%s:%s:%s', NEW.branch_id, NEW.medicine_id, v_min_expiry))
            ON CONFLICT (dedupe_key) WHERE status = 'open'
            DO UPDATE SET message = EXCLUDED.message
            RETURNING alert_id INTO v_alert_id;

            PERFORM pg_notify('meditrack_alerts', json_build_object(
                'alert_id', v_alert_id, 'type', 'near_expiry', 'branch_id', NEW.branch_id,
                'days', v_days)::text);
        END IF;
    END IF;

    RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_zz_alert_notify ON inventory.stock_ledger;
CREATE TRIGGER trg_zz_alert_notify
    AFTER INSERT ON inventory.stock_ledger
    FOR EACH ROW EXECUTE FUNCTION inventory.tg_alert_notify();
