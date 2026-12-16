import { query, withTransaction } from '../config/db.config.js';

export async function suggestions({ branchId }) {
  const { rows } = await query('SELECT * FROM inventory.fn_reorder_suggestions($1)', [branchId]);
  return rows;
}

export async function createPurchaseOrder({ context, branchId, supplierId, items, expectedAt, notes, approvalId }) {
  return withTransaction({ ...context, branchId }, async (client) => {
    const { rows } = await client.query(
      'SELECT inventory.sp_create_purchase_order($1, $2, $3, $4::jsonb, $5, $6, $7) AS result',
      [branchId, supplierId, context.userId, JSON.stringify(items), expectedAt || null, notes || null, approvalId || null],
    );
    return rows[0].result;
  });
}

export async function receiveGoods({ context, branchId, supplierId, items, poId, invoiceNo, invoiceDate, notes }) {
  return withTransaction({ ...context, branchId }, async (client) => {
    const { rows } = await client.query(
      'SELECT inventory.sp_receive_goods($1, $2, $3, $4::jsonb, $5, $6, $7, $8) AS result',
      [branchId, supplierId, context.userId, JSON.stringify(items), poId || null, invoiceNo || null, invoiceDate || null, notes || null],
    );
    return rows[0].result;
  });
}

export async function listPurchaseOrders({ branchId, status, limit = 50, offset = 0 }) {
  const { rows } = await query(
    `SELECT po.*, s.name AS supplier_name, u.full_name AS requested_by_name,
            count(poi.po_item_id) AS lines
       FROM inventory.purchase_orders po
       JOIN inventory.suppliers s ON s.supplier_id = po.supplier_id
       LEFT JOIN auth.users u ON u.user_id = po.requested_by
       LEFT JOIN inventory.purchase_order_items poi ON poi.po_id = po.po_id
      WHERE ($1::bigint IS NULL OR po.branch_id = $1)
        AND ($2::text IS NULL OR po.status = $2::inventory.po_status)
      GROUP BY po.po_id, s.name, u.full_name
      ORDER BY po.created_at DESC
      LIMIT $3 OFFSET $4`,
    [branchId || null, status || null, limit, offset],
  );
  return rows;
}

export async function getPurchaseOrder(poId) {
  const { rows } = await query(
    `SELECT po.*, s.name AS supplier_name FROM inventory.purchase_orders po
       JOIN inventory.suppliers s ON s.supplier_id = po.supplier_id
      WHERE po.po_id = $1`,
    [poId],
  );
  if (!rows[0]) return null;
  const items = await query(
    `SELECT poi.*, m.name AS medicine_name, m.sku FROM inventory.purchase_order_items poi
       JOIN inventory.medicines m ON m.medicine_id = poi.medicine_id
      WHERE poi.po_id = $1`,
    [poId],
  );
  return { ...rows[0], items: items.rows };
}

export async function approvePurchaseOrder({ poId, actor, branchId }) {
  return withTransaction({ branchId }, async (client) => {
    await client.query('SELECT auth.fn_require_permission($1, $2, $3, $4)', ['purchase_orders', 'approve', branchId, actor]);
    const { rows } = await client.query(
      `UPDATE inventory.purchase_orders
          SET status = 'approved', approved_by = $2, approved_at = now()
        WHERE po_id = $1 AND status IN ('draft', 'pending_approval')
        RETURNING po_id, po_no, status`,
      [poId, actor],
    );
    if (!rows[0]) throw Object.assign(new Error('Purchase order cannot be approved in its current state'), { status: 422 });
    return rows[0];
  });
}


