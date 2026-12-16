import { query, withTransaction } from '../config/db.config.js';

/** Preview which batches a bill would take, without locking or writing anything. */
export async function previewAllocation({ medicineId, branchId, qty, asOf }) {
  const { rows } = await query(
    `SELECT batch_id, batch_no, expiry_date, qty_taken, unit_cost, mrp
       FROM inventory.fn_fefo_allocate($1, $2, $3, coalesce($4::date, CURRENT_DATE), false)`,
    [medicineId, branchId, qty, asOf || null],
  );
  return rows;
}

export async function availableStock({ medicineId, branchId }) {
  const { rows } = await query(
    `SELECT coalesce(sum(qty_on_hand), 0) AS available, min(expiry_date) AS earliest_expiry,
            count(*) AS batches
       FROM inventory.batches
      WHERE medicine_id = $1 AND branch_id = $2
        AND status = 'active' AND qty_on_hand > 0 AND expiry_date >= CURRENT_DATE`,
    [medicineId, branchId],
  );
  return rows[0];
}

/**
 * The whole sale happens inside one database transaction in
 * sales.sp_dispense_medicine(): locks, FEFO split, safety checks, limits,
 * invoice number, ledger and payment. The API only supplies the actor and the
 * items, and never writes stock itself.
 */
export async function dispense({ context, branchId, cashierId, items, customerId, paymentMode, prescriptionId, notes, approvalId }) {
  return withTransaction({ ...context, branchId }, async (client) => {
    const { rows } = await client.query(
      `SELECT sales.sp_dispense_medicine($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9) AS result`,
      [
        branchId,
        cashierId,
        JSON.stringify(items),
        customerId || null,
        paymentMode || 'cash',
        prescriptionId || null,
        notes || null,
        approvalId || null,
        context.requestId || null,
      ],
    );
    return rows[0].result;
  });
}

export async function getSale({ saleId, saleDate, branchId }) {
  const { rows } = await query(
    `SELECT s.*, c.name AS customer_name, c.phone AS customer_phone,
            u.full_name AS cashier_name, br.name AS branch_name, br.address AS branch_address,
            br.gstin AS branch_gstin
       FROM sales.sales s
       LEFT JOIN sales.customers c ON c.customer_id = s.customer_id
       LEFT JOIN auth.users u ON u.user_id = s.cashier_id
       JOIN inventory.branches br ON br.branch_id = s.branch_id
      WHERE s.sale_id = $1 AND ($2::date IS NULL OR s.sale_date = $2::date)
        AND ($3::bigint IS NULL OR s.branch_id = $3)`,
    [saleId, saleDate || null, branchId || null],
  );
  const sale = rows[0];
  if (!sale) return null;

  const items = await query(
    `SELECT si.*, m.name AS medicine_name, m.sku, b.batch_no, b.expiry_date
       FROM sales.sale_items si
       JOIN inventory.medicines m ON m.medicine_id = si.medicine_id
       JOIN inventory.batches b ON b.batch_id = si.batch_id
      WHERE si.sale_id = $1 AND si.sale_date = $2`,
    [saleId, sale.sale_date],
  );

  const payments = await query(
    'SELECT * FROM sales.payments WHERE sale_id = $1 AND sale_date = $2 ORDER BY paid_at',
    [saleId, sale.sale_date],
  );

  return { ...sale, items: items.rows, payments: payments.rows };
}

export async function listSales({ branchId, from, to, cashierId, limit, offset }) {
  const { rows } = await query(
    `SELECT s.sale_id, s.sale_date, s.invoice_no, s.total, s.payment_status, s.status,
            s.customer_id, c.name AS customer_name, u.full_name AS cashier_name,
            count(si.sale_item_id) AS lines
       FROM sales.sales s
       LEFT JOIN sales.customers c ON c.customer_id = s.customer_id
       LEFT JOIN auth.users u ON u.user_id = s.cashier_id
       LEFT JOIN sales.sale_items si ON si.sale_id = s.sale_id AND si.sale_date = s.sale_date
      WHERE ($1::bigint IS NULL OR s.branch_id = $1)
        AND ($2::date IS NULL OR s.sale_date >= $2::date)
        AND ($3::date IS NULL OR s.sale_date <= $3::date)
        AND ($4::uuid IS NULL OR s.cashier_id = $4)
      GROUP BY s.sale_id, s.sale_date, c.name, u.full_name
      ORDER BY s.sale_date DESC, s.sale_id DESC
      LIMIT $5 OFFSET $6`,
    [branchId || null, from || null, to || null, cashierId || null, limit, offset],
  );
  return rows;
}
