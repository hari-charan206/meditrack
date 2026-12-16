import { query } from '../config/db.config.js';

const branchClause = (index = 1) => `($${index}::bigint IS NULL OR branch_id = $${index})`;

// ---------------------------------------------------------------------------
// Filter dropdown options for the reports screen. Read-only lookups over the
// master tables; no report rows are produced here.
// ---------------------------------------------------------------------------
export async function optionCategories() {
  const { rows } = await query(
    `SELECT category_id, code, name FROM inventory.categories WHERE is_active ORDER BY name`,
  );
  return rows;
}

export async function optionSuppliers() {
  const { rows } = await query(
    `SELECT supplier_id, code, name FROM inventory.suppliers WHERE is_active ORDER BY name`,
  );
  return rows;
}

export async function optionCashiers() {
  const { rows } = await query(
    `SELECT user_id, full_name AS name FROM auth.users WHERE is_active ORDER BY full_name`,
  );
  return rows;
}

// ---------------------------------------------------------------------------
// Dashboard - the six KPIs plus the trend, expiry buckets, top medicines and
// open alerts the overview screen renders. Everything is read live; nothing is
// cached on the way in.
// ---------------------------------------------------------------------------
export async function dashboard({ branchId } = {}) {
  const branch = branchId || null;

  const [{ rows: kpiRows }, { rows: trend }, { rows: expiry }, { rows: topMedicines }, { rows: alerts }] =
    await Promise.all([
      query(
        `
          SELECT
              COALESCE(s.sales_today, 0)           AS sales_today,
              COALESCE(s.bills_today, 0)           AS bills_today,
              COALESCE(s.sales_last_7, 0)          AS sales_last_7,
              COALESCE(b.stock_value, 0)           AS stock_value,
              COALESCE(b.expired_value, 0)         AS expired_value,
              COALESCE(b.near_expiry_batches, 0)   AS near_expiry_batches,
              COALESCE(l.low_stock_items, 0)       AS low_stock_items,
              COALESCE(a.open_alerts, 0)           AS open_alerts
          FROM
            (SELECT round(COALESCE(sum(total), 0), 2) AS sales_today,
                    count(*)                          AS bills_today,
                    round(COALESCE(sum(total) FILTER (
                        WHERE sale_date >= CURRENT_DATE - 6), 0), 2) AS sales_last_7
               FROM sales.sales
              WHERE status = 'completed'
                AND ($1::bigint IS NULL OR branch_id = $1)) s,
            (SELECT round(COALESCE(sum(qty_on_hand * cost_price), 0), 2) AS stock_value,
                    round(COALESCE(sum(qty_on_hand * cost_price) FILTER (
                        WHERE expiry_date < CURRENT_DATE), 0), 2) AS expired_value,
                    count(*) FILTER (WHERE expiry_date >= CURRENT_DATE
                                       AND expiry_date <= CURRENT_DATE + 90) AS near_expiry_batches
               FROM inventory.batches
              WHERE qty_on_hand > 0
                AND status IN ('active', 'quarantine', 'expired')
                AND ($1::bigint IS NULL OR branch_id = $1)) b,
            (SELECT count(*) AS low_stock_items
               FROM inventory.v_low_stock_reorder
              WHERE ($1::bigint IS NULL OR branch_id = $1)) l,
            (SELECT count(*) AS open_alerts
               FROM inventory.alerts
              WHERE status = 'open'
                AND ($1::bigint IS NULL OR branch_id = $1)) a
        `,
        [branch],
      ),
      query(
        `
          SELECT d::date AS sale_date,
                 round(COALESCE(sum(s.total), 0), 2) AS revenue
            FROM generate_series(CURRENT_DATE - 13, CURRENT_DATE, interval '1 day') d
            LEFT JOIN sales.sales s
                   ON s.sale_date = d::date
                  AND s.status = 'completed'
                  AND ($1::bigint IS NULL OR s.branch_id = $1)
           GROUP BY d
           ORDER BY d
        `,
        [branch],
      ),
      query(
        `
          SELECT bucket,
                 count(*)           AS batches,
                 sum(qty_on_hand)   AS units
            FROM inventory.v_expiry_status
           WHERE ($1::bigint IS NULL OR branch_id = $1)
           GROUP BY bucket
           ORDER BY bucket
        `,
        [branch],
      ),
      query(
        `
          SELECT m.name,
                 sum(si.qty)                        AS units,
                 round(sum(si.line_total), 2)       AS revenue
            FROM sales.sale_items si
            JOIN sales.sales s        ON s.sale_id = si.sale_id AND s.sale_date = si.sale_date
            JOIN inventory.medicines m ON m.medicine_id = si.medicine_id
           WHERE s.status = 'completed'
             AND s.sale_date >= CURRENT_DATE - 30
             AND ($1::bigint IS NULL OR s.branch_id = $1)
           GROUP BY m.medicine_id, m.name
           ORDER BY revenue DESC
           LIMIT 5
        `,
        [branch],
      ),
      query(
        `
          SELECT alert_id, title, message, severity, created_at
            FROM inventory.alerts
           WHERE status = 'open'
             AND ($1::bigint IS NULL OR branch_id = $1)
           ORDER BY CASE severity WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END,
                    created_at DESC
           LIMIT 6
        `,
        [branch],
      ),
    ]);

  return {
    kpis: kpiRows[0] || {},
    trend,
    expiry,
    topMedicines,
    alerts,
  };
}

// ---------------------------------------------------------------------------
// Stock overview - one row per medicine and branch from inventory.v_stock_summary.
// ---------------------------------------------------------------------------
export async function stockOverview({ branchId, search, limit = 50, offset = 0 } = {}) {
  const { rows } = await query(
    `
      SELECT medicine_id, sku, medicine_name, schedule, reorder_point, reorder_qty,
             branch_id, branch_code, branch_name, batch_count, qty_on_hand,
             stock_value_at_cost, stock_value_at_mrp, earliest_expiry,
             expired_batches, near_expiry_batches
        FROM inventory.v_stock_summary
       WHERE branch_id IS NOT NULL
         AND ($1::bigint IS NULL OR branch_id = $1)
         AND ($2::text IS NULL OR medicine_name ILIKE '%' || $2 || '%' OR sku ILIKE '%' || $2 || '%')
       ORDER BY medicine_name, branch_code
       LIMIT $3 OFFSET $4
    `,
    [branchId || null, search || null, limit, offset],
  );
  return rows;
}

// ---------------------------------------------------------------------------
// Stock turnover - the slowest movers by days of cover, for the stock screen.
// ---------------------------------------------------------------------------
export async function stockTurnover({ branchId } = {}) {
  const { rows } = await query(
    `
      SELECT m.sku,
             m.name                                     AS medicine_name,
             round(COALESCE(st.qty, 0), 2)              AS units,
             round(COALESCE(st.value, 0), 2)            AS value,
             round(COALESCE(sold.units, 0) / 90.0, 2)   AS avg_daily_units,
             CASE WHEN COALESCE(sold.units, 0) = 0 THEN NULL
                  ELSE round(COALESCE(st.qty, 0) / (sold.units / 90.0), 1)
             END                                        AS days_of_stock_left
        FROM inventory.medicines m
        LEFT JOIN (
            SELECT b.medicine_id,
                   sum(b.qty_on_hand)                 AS qty,
                   sum(b.qty_on_hand * b.cost_price)  AS value
              FROM inventory.batches b
             WHERE b.qty_on_hand > 0
               AND b.status IN ('active', 'quarantine')
               AND ($1::bigint IS NULL OR b.branch_id = $1)
             GROUP BY b.medicine_id
        ) st ON st.medicine_id = m.medicine_id
        LEFT JOIN (
            SELECT si.medicine_id, sum(si.qty) AS units
              FROM sales.sale_items si
              JOIN sales.sales s ON s.sale_id = si.sale_id AND s.sale_date = si.sale_date
             WHERE s.status = 'completed'
               AND s.sale_date >= CURRENT_DATE - 90
               AND ($1::bigint IS NULL OR s.branch_id = $1)
             GROUP BY si.medicine_id
        ) sold ON sold.medicine_id = m.medicine_id
       WHERE m.is_active
       ORDER BY days_of_stock_left DESC NULLS FIRST, m.name
       LIMIT 10
    `,
    [branchId || null],
  );
  return rows;
}

// ---------------------------------------------------------------------------
// 1. Expiry report
// ---------------------------------------------------------------------------
export async function expiryReport({
  branchId,
  fromDate,
  toDate,
  categoryId,
  expiredOnly = false,
  limit = 5000,
  offset = 0,
} = {}) {
  const { rows } = await query(
    `
      SELECT *
        FROM reports.v_expiry_report
       WHERE ($1::bigint IS NULL OR branch_id = $1)
         AND ($2::bigint IS NULL OR sku IN (SELECT sku FROM inventory.medicines WHERE category_id = $2))
         AND (
               ($3::boolean AND expiry_date < CURRENT_DATE)
            OR (NOT $3::boolean AND (
                   expiry_date < CURRENT_DATE
                OR (expiry_date >= COALESCE($4::date, CURRENT_DATE)
                    AND expiry_date <= COALESCE($5::date, CURRENT_DATE + 90))
               ))
         )
       ORDER BY expiry_date, batch_no
       LIMIT $6 OFFSET $7
    `,
    [branchId || null, categoryId || null, !!expiredOnly, fromDate || null, toDate || null, limit, offset],
  );

  return rows;
}

// ---------------------------------------------------------------------------
// 2. Stock movement report - quantity in and out per medicine per month.
//    Returns both detail rows and rollup by medicine/year when a month filter
//    is not in effect.
// ---------------------------------------------------------------------------
export async function stockMovementReport({
  branchId,
  fromDate,
  toDate,
  medicineId,
  categoryId,
  groupBy = 'month',
} = {}) {
  const whereSql = `
      WHERE ($1::bigint IS NULL OR branch_id = $1)
        AND ($2::bigint IS NULL OR medicine_id IN (SELECT medicine_id FROM inventory.medicines WHERE category_id = $2))
        AND ($3::bigint IS NULL OR medicine_id = $3)
        AND ($4::date IS NULL OR month_start >= date_trunc('month', $4::date))
        AND ($5::date IS NULL OR month_start <= date_trunc('month', $5::date))
  `;
  const params = [branchId || null, categoryId || null, medicineId || null, fromDate || null, toDate || null];

  if (groupBy === 'month') {
    const { rows } = await query(
      `
        SELECT
          medicine_id,
          sku,
          medicine_name,
          branch_id,
          branch_code,
          year,
          month,
          month_start,
          sum(qty_in)   AS qty_in,
          sum(qty_out)  AS qty_out,
          sum(qty_in) - sum(qty_out) AS net_change,
          round(sum(value_in), 2)  AS value_in,
          round(sum(value_out), 2) AS value_out
        FROM reports.v_stock_movement
        ${whereSql}
        GROUP BY medicine_id, sku, medicine_name, branch_id, branch_code, year, month, month_start
        ORDER BY year DESC, month DESC, medicine_name
      `,
      params,
    );
    return rows;
  }

  // Rollup by medicine and year only (e.g. for a year-to-date total).
  const { rows } = await query(
    `
      SELECT
        medicine_id,
        sku,
        medicine_name,
        branch_id,
        branch_code,
        year,
        sum(qty_in)   AS qty_in,
        sum(qty_out)  AS qty_out,
        sum(qty_in) - sum(qty_out) AS net_change,
        round(sum(value_in), 2)  AS value_in,
        round(sum(value_out), 2) AS value_out
      FROM reports.v_stock_movement
      ${whereSql}
      GROUP BY medicine_id, sku, medicine_name, branch_id, branch_code, year
      ORDER BY year DESC, medicine_name
    `,
    params,
  );
  return rows;
}

// ---------------------------------------------------------------------------
// 3. Sales report - by date, medicine, or cashier.
// ---------------------------------------------------------------------------
export async function salesReport({
  branchId,
  fromDate,
  toDate,
  medicineId,
  cashierId,
  customerId,
  categoryId,
  limit = 5000,
  offset = 0,
} = {}) {
  const where = [];
  const params = [];
  let i = 1;

  if (branchId != null) {
    where.push(`($${i}::bigint IS NULL OR branch_id = $${i})`);
    params.push(branchId);
    i += 1;
  }
  if (fromDate != null) {
    where.push(`sale_date >= $${i}::date`);
    params.push(fromDate);
    i += 1;
  }
  if (toDate != null) {
    where.push(`sale_date <= $${i}::date`);
    params.push(toDate);
    i += 1;
  }
  if (medicineId != null) {
    where.push(`medicine_id = $${i}::bigint`);
    params.push(medicineId);
    i += 1;
  }
  if (cashierId != null) {
    where.push(`cashier_id = $${i}::uuid`);
    params.push(cashierId);
    i += 1;
  }
  if (customerId != null) {
    where.push(`customer_id = $${i}::bigint`);
    params.push(customerId);
    i += 1;
  }
  if (categoryId != null) {
    where.push(`category_id = $${i}::bigint`);
    params.push(categoryId);
    i += 1;
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const { rows } = await query(
    `
      SELECT *
      FROM reports.v_sales_report
      ${whereSql}
      ORDER BY sale_date DESC, sale_id
      LIMIT $${i} OFFSET $${i + 1}
    `,
    [...params, limit, offset],
  );

  return rows;
}

// ---------------------------------------------------------------------------
// 4. Purchase & goods receipt report - by supplier and date range.
// ---------------------------------------------------------------------------
export async function purchaseGrnReport({
  branchId,
  fromDate,
  toDate,
  supplierId,
  status,
  includeReceipts = true,
  limit = 5000,
  offset = 0,
} = {}) {
  const where = [`po_status <> 'cancelled'`];
  const params = [];
  let i = 1;

  if (branchId != null) {
    where.push(`($${i}::bigint IS NULL OR branch_id = $${i})`);
    params.push(branchId);
    i += 1;
  }
  // A document belongs to the window if either the order or its receipt falls in it.
  if (fromDate != null) {
    where.push(`COALESCE(received_at::date, po_created_at::date) >= $${i}::date`);
    params.push(fromDate);
    i += 1;
  }
  if (toDate != null) {
    where.push(`COALESCE(received_at::date, po_created_at::date) <= $${i}::date`);
    params.push(toDate);
    i += 1;
  }
  if (supplierId != null) {
    where.push(`supplier_id = $${i}::bigint`);
    params.push(supplierId);
    i += 1;
  }
  if (status != null) {
    where.push(`po_status = $${i}::inventory.po_status`);
    params.push(status);
    i += 1;
  }

  // includeReceipts=false narrows the report to orders still waiting for goods.
  if (includeReceipts === false) {
    where.push(`grn_id IS NULL`);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const { rows } = await query(
    `
      SELECT *
      FROM reports.v_purchase_grn_report
      ${whereSql}
      ORDER BY po_created_at DESC, po_id, grn_id
      LIMIT $${i} OFFSET $${i + 1}
    `,
    [...params, limit, offset],
  );

  return rows;
}

// ---------------------------------------------------------------------------
// 5. Expired / written-off loss report - from adjustments.
// ---------------------------------------------------------------------------
export async function adjustmentLossReport({
  branchId,
  fromDate,
  toDate,
  medicineId,
  categoryId,
  supplierId,
  status,
  onlyValueLoss = false,
  limit = 5000,
  offset = 0,
} = {}) {
  const where = [];
  const params = [];
  let i = 1;

  if (branchId != null) {
    where.push(`($${i}::bigint IS NULL OR branch_id = $${i})`);
    params.push(branchId);
    i += 1;
  }
  if (fromDate != null) {
    where.push(`created_at::date >= $${i}::date`);
    params.push(fromDate);
    i += 1;
  }
  if (toDate != null) {
    where.push(`created_at::date <= $${i}::date`);
    params.push(toDate);
    i += 1;
  }
  if (medicineId != null) {
    where.push(`medicine_id = $${i}::bigint`);
    params.push(medicineId);
    i += 1;
  }
  if (categoryId != null) {
    where.push(`medicine_id IN (SELECT medicine_id FROM inventory.medicines WHERE category_id = $${i})`);
    params.push(categoryId);
    i += 1;
  }
  if (supplierId != null) {
    where.push(`batch_id IN (SELECT batch_id FROM inventory.batches WHERE supplier_id = $${i})`);
    params.push(supplierId);
    i += 1;
  }
  if (status != null) {
    where.push(`status = $${i}::audit.approval_status`);
    params.push(status);
    i += 1;
  }
  if (onlyValueLoss) {
    where.push(`qty_lost > 0`);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const { rows } = await query(
    `
      SELECT *
      FROM reports.v_adjustment_loss
      ${whereSql}
      ORDER BY created_at DESC, adjustment_id
      LIMIT $${i} OFFSET $${i + 1}
    `,
    [...params, limit, offset],
  );

  return rows;
}
