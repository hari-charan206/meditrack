import { query } from '../config/db.config.js';

export async function forecast({ medicineId, branchId, horizonDays = 30 }) {
  const { rows } = await query('SELECT inventory.fn_forecast_demand($1, $2, $3) AS result', [
    medicineId,
    branchId,
    horizonDays,
  ]);
  return rows[0].result;
}

/** Forecast every medicine that sold in the last 90 days, for the buying screen. */
export async function forecastAll({ branchId, horizonDays = 30, limit = 50 }) {
  const { rows } = await query(
    `SELECT m.medicine_id, m.sku, m.name,
            inventory.fn_forecast_demand(m.medicine_id, $1, $2) AS forecast
       FROM inventory.medicines m
      WHERE m.is_active
        AND EXISTS (
          SELECT 1 FROM sales.sale_items si
          JOIN sales.sales s ON s.sale_id = si.sale_id AND s.sale_date = si.sale_date
          WHERE si.medicine_id = m.medicine_id AND s.branch_id = $1
            AND s.sale_date >= CURRENT_DATE - 90
        )
      ORDER BY m.name
      LIMIT $3`,
    [branchId, horizonDays, limit],
  );
  return rows;
}
