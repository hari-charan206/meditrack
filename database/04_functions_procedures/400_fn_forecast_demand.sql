-- 400_fn_forecast_demand.sql
-- Simple, explainable demand forecast: a 7-day and 30-day moving average plus
-- the trend between them, projected forward. Deliberately not a black box: a
-- pharmacy buyer must be able to understand why a number was suggested.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION inventory.fn_forecast_demand(
    p_medicine_id bigint,
    p_branch_id   bigint,
    p_horizon_days integer DEFAULT 30
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_daily   numeric := 0;
    v_ma7     numeric := 0;
    v_ma30    numeric := 0;
    v_trend   numeric := 0;
    v_on_hand numeric := 0;
    v_cover   numeric := NULL;
BEGIN
    WITH d AS (
        SELECT s.sale_date, sum(si.qty) AS qty
        FROM sales.sale_items si
        JOIN sales.sales s ON s.sale_id = si.sale_id AND s.sale_date = si.sale_date
        WHERE si.medicine_id = p_medicine_id
          AND s.branch_id = p_branch_id
          AND s.status <> 'void'
          AND s.sale_date >= CURRENT_DATE - 30
        GROUP BY s.sale_date
    )
    SELECT coalesce(avg(qty) FILTER (WHERE sale_date >= CURRENT_DATE - 7), 0),
           coalesce(avg(qty), 0)
    INTO v_ma7, v_ma30
    FROM d;

    IF v_ma7 = 0 AND v_ma30 > 0 THEN
        v_ma7 := v_ma30;      -- no sales this week: fall back to the month
    END IF;

    v_daily := round((v_ma7 * 0.6 + v_ma30 * 0.4), 3);
    v_trend := CASE WHEN v_ma30 > 0 THEN round((v_ma7 - v_ma30) / v_ma30 * 100, 1) ELSE 0 END;

    SELECT coalesce(sum(b.qty_on_hand), 0) INTO v_on_hand
    FROM inventory.batches b
    WHERE b.medicine_id = p_medicine_id AND b.branch_id = p_branch_id
      AND b.status = 'active' AND b.expiry_date >= CURRENT_DATE;

    IF v_daily > 0 THEN
        v_cover := round(v_on_hand / v_daily, 1);
    END IF;

    RETURN jsonb_build_object(
        'medicine_id', p_medicine_id,
        'branch_id', p_branch_id,
        'avg_daily_7', round(v_ma7, 2),
        'avg_daily_30', round(v_ma30, 2),
        'forecast_daily', v_daily,
        'trend_pct', v_trend,
        'projected_demand', round(v_daily * p_horizon_days, 0),
        'horizon_days', p_horizon_days,
        'qty_on_hand', v_on_hand,
        'days_of_cover', v_cover,
        'method', 'weighted moving average (7d 60%, 30d 40%)'
    );
END $$;
