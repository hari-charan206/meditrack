import { query, withTransaction } from '../config/db.config.js';
import { asyncHandler } from '../middleware/error.middleware.js';
import { ok, created } from '../utils/response.helper.js';
import * as reportService from '../services/report.service.js';
import * as expiryService from '../services/expiry.service.js';
import * as reorderService from '../services/reorder.service.js';

export const overview = asyncHandler(async (req, res) =>
  ok(
    res,
    await reportService.stockOverview({
      branchId: req.branchId,
      search: req.query.search || null,
      limit: Number(req.query.pageSize) || 50,
      offset: ((Number(req.query.page) || 1) - 1) * (Number(req.query.pageSize) || 50),
    }),
  ),
);

export const expiry = asyncHandler(async (req, res) =>
  ok(res, await expiryService.expiringBatches({ branchId: req.branchId, bucket: req.query.bucket || null })),
);

export const buckets = asyncHandler(async (req, res) =>
  ok(res, await expiryService.expiryBuckets({ branchId: req.branchId })),
);

export const ledger = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT l.ledger_id, l.created_at, l.movement_type, l.qty_change, l.balance_after,
            l.reference_type, l.reference_id, l.notes, l.unit_cost,
            m.name AS medicine_name, b.batch_no, u.full_name AS actor
       FROM inventory.stock_ledger l
       JOIN inventory.medicines m ON m.medicine_id = l.medicine_id
       JOIN inventory.batches b ON b.batch_id = l.batch_id
       LEFT JOIN auth.users u ON u.user_id = l.created_by
      WHERE ($1::bigint IS NULL OR l.branch_id = $1)
        AND ($2::bigint IS NULL OR l.batch_id = $2)
      ORDER BY l.created_at DESC LIMIT 200`,
    [req.branchId || null, req.query.batchId || null],
  );
  return ok(res, rows);
});

export const adjust = asyncHandler(async (req, res) => {
  const result = await withTransaction({ ...req.context, branchId: req.branchId }, async (client) => {
    await client.query('SELECT auth.fn_require_permission($1, $2, $3, $4)', [
      'stock',
      'edit',
      req.branchId,
      req.user.userId,
    ]);
    const batch = await client.query(
      'SELECT batch_id, medicine_id, branch_id, qty_on_hand, cost_price FROM inventory.batches WHERE batch_id = $1 FOR UPDATE',
      [req.body.batch_id],
    );
    if (!batch.rows[0]) throw Object.assign(new Error('Batch not found'), { status: 404 });

    const qtyChange = Number(req.body.qty_change);
    const value = Math.abs(qtyChange) * Number(batch.rows[0].cost_price);

    const approval = await client.query(
      'SELECT auth.fn_check_limit($1, $2, $3, $4, $5, $6, $7, $8) AS approval_id',
      [
        req.user.userId,
        'writeoff_value',
        value,
        'stock_adjustment',
        req.branchId,
        `Stock adjustment of ${qtyChange} units`,
        JSON.stringify({ batch_id: req.body.batch_id, qty_change: qtyChange, reason: req.body.reason }),
        req.body.approval_id || null,
      ],
    );
    if (approval.rows[0].approval_id && !req.body.approval_id) {
      return { status: 'pending_approval', approval_id: approval.rows[0].approval_id };
    }

    const adjustment = await client.query(
      `INSERT INTO inventory.stock_adjustments (batch_id, qty_change, reason, value_amount,
          status, created_by, applied_at)
       VALUES ($1,$2,$3,$4,'approved',$5, now()) RETURNING adjustment_id`,
      [req.body.batch_id, qtyChange, req.body.reason, value, req.user.userId],
    );

    await client.query(
      `INSERT INTO inventory.stock_ledger (batch_id, medicine_id, branch_id, movement_type,
          qty_change, unit_cost, reference_type, reference_id, notes, created_by)
       VALUES ($1,$2,$3,'adjustment',$4,$5,'adjustment',$6,$7,$8)`,
      [
        batch.rows[0].batch_id,
        batch.rows[0].medicine_id,
        batch.rows[0].branch_id,
        qtyChange,
        batch.rows[0].cost_price,
        adjustment.rows[0].adjustment_id,
        req.body.reason,
        req.user.userId,
      ],
    );

    return { status: 'completed', adjustment_id: adjustment.rows[0].adjustment_id };
  });
  return result.status === 'pending_approval' ? res.status(202).json({ ok: true, data: result }) : created(res, result);
});

export const writeOff = asyncHandler(async (req, res) => {
  const result = await expiryService.writeOff({
    context: req.context,
    branchId: req.branchId,
    batchIds: req.body.batch_ids,
    reason: req.body.reason,
    approvalId: req.body.approval_id,
  });
  return result.status === 'pending_approval' ? res.status(202).json({ ok: true, data: result }) : ok(res, result);
});

export const reorderSuggestions = asyncHandler(async (req, res) => {
  const suggestions = await (req.branchId
    ? reorderService.suggestions({ branchId: req.branchId })
    : Promise.resolve([]));
  return ok(res, suggestions);
});

export const counts = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT c.count_id, c.count_no, c.status, c.created_at, c.counted_at, b.code AS branch_code,
            (SELECT count(*) FROM inventory.stock_count_items i WHERE i.count_id = c.count_id) AS lines
       FROM inventory.stock_counts c JOIN inventory.branches b ON b.branch_id = c.branch_id
      ORDER BY c.created_at DESC LIMIT 50`,
  );
  return ok(res, rows);
});
