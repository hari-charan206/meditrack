import { query, withTransaction } from '../config/db.config.js';

export async function expiryBuckets({ branchId }) {
  const { rows } = await query(
    `SELECT bucket, count(*) AS batches, coalesce(sum(qty_on_hand), 0) AS units,
            round(coalesce(sum(stock_value_at_cost), 0), 2) AS value_at_cost,
            round(coalesce(sum(stock_value_at_mrp), 0), 2) AS value_at_mrp
       FROM inventory.v_expiry_status
      WHERE ($1::bigint IS NULL OR branch_id = $1)
      GROUP BY bucket
      ORDER BY bucket`,
    [branchId || null],
  );
  return rows;
}

export async function expiringBatches({ branchId, bucket, limit = 100, offset = 0 }) {
  const { rows } = await query(
    `SELECT * FROM inventory.v_expiry_status
      WHERE ($1::bigint IS NULL OR branch_id = $1)
        AND ($2::text IS NULL OR bucket = $2::inventory.expiry_bucket)
      ORDER BY expiry_date ASC, medicine_name
      LIMIT $3 OFFSET $4`,
    [branchId || null, bucket || null, limit, offset],
  );
  return rows;
}

export async function quarantineBatch({ batchId, reason, context, branchId }) {
  return withTransaction({ ...context, branchId }, async (client) => {
    await client.query('SELECT auth.fn_require_permission($1, $2, $3, $4)', [
      'batches',
      'edit',
      branchId,
      context.userId,
    ]);
    const { rows } = await client.query(
      `UPDATE inventory.batches
          SET status = 'quarantine'
        WHERE batch_id = $1 AND status = 'active'
        RETURNING batch_id, batch_no, status`,
      [batchId],
    );
    if (!rows[0]) throw Object.assign(new Error('Batch not found or not active'), { status: 404 });
    return { ...rows[0], reason };
  });
}

export async function writeOff({ context, branchId, batchIds, reason, approvalId }) {
  return withTransaction({ ...context, branchId }, async (client) => {
    const { rows } = await client.query(
      'SELECT inventory.sp_write_off_expired($1, $2, $3, $4) AS result',
      [context.userId, batchIds, reason, approvalId || null],
    );
    return rows[0].result;
  });
}

export async function suggestDiscounts({ branchId, days = 60 }) {
  // Near-expiry stock is offered at a suggested markdown, deepest closest to expiry.
  const { rows } = await query(
    `SELECT medicine_id, medicine_name, batch_no, expiry_date, days_to_expiry, qty_on_hand,
            mrp, cost_price,
            CASE WHEN days_to_expiry <= 15 THEN 30
                 WHEN days_to_expiry <= 30 THEN 20
                 WHEN days_to_expiry <= 60 THEN 10
                 ELSE 0 END AS suggested_discount_pct
       FROM inventory.v_expiry_status
      WHERE ($1::bigint IS NULL OR branch_id = $1)
        AND bucket IN ('d30', 'd60')
        AND days_to_expiry <= $2
      ORDER BY days_to_expiry ASC`,
    [branchId || null, days],
  );
  return rows;
}
