import { query, withTransaction } from '../config/db.config.js';
import { asyncHandler } from '../middleware/error.middleware.js';
import { ok, created, paginated, pagination } from '../utils/response.helper.js';
import { appConfig } from '../config/app.config.js';
import * as expiryService from '../services/expiry.service.js';

/** Batch numbers read as <first two letters of the medicine>-<two digit run>, e.g. Omez 20 -> OM-01. */
function batchPrefix(name) {
  const letters = String(name || '').replace(/[^A-Za-z]/g, '').toUpperCase();
  return letters.slice(0, 2) || 'MD';
}

async function nextBatchNo(run, medicineId) {
  const medicine = await run('SELECT name FROM inventory.medicines WHERE medicine_id = $1', [medicineId]);
  if (!medicine.rows[0]) return null;
  const prefix = batchPrefix(medicine.rows[0].name);
  const used = await run(
    `SELECT batch_no FROM inventory.batches
      WHERE medicine_id = $1 AND batch_no ~ ('^' || $2 || '-[0-9]+$')`,
    [medicineId, prefix],
  );
  const highest = used.rows.reduce((max, row) => {
    const value = Number(String(row.batch_no).split('-').pop());
    return Number.isFinite(value) && value > max ? value : max;
  }, 0);
  return `${prefix}-${String(highest + 1).padStart(2, '0')}`;
}

/** Suggests the next batch number for a medicine so the form never asks for one. */
export const nextNo = asyncHandler(async (req, res) => {
  const batchNo = await nextBatchNo(query, req.query.medicineId);
  if (!batchNo) return res.status(404).json({ ok: false, error: { message: 'Medicine not found' } });
  return ok(res, { batch_no: batchNo });
});

export const list = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = pagination(req, appConfig);
  const { rows } = await query(
    `SELECT b.batch_id, b.batch_no, b.medicine_id, m.name AS medicine_name, m.sku,
            b.branch_id, br.code AS branch_code, b.expiry_date, b.mfg_date, b.qty_on_hand,
            b.cost_price, b.mrp, b.status, (b.expiry_date - CURRENT_DATE) AS days_to_expiry
       FROM inventory.batches b
       JOIN inventory.medicines m ON m.medicine_id = b.medicine_id
       JOIN inventory.branches br ON br.branch_id = b.branch_id
      WHERE ($1::bigint IS NULL OR b.branch_id = $1)
        AND ($2::bigint IS NULL OR b.medicine_id = $2)
        AND ($3::text IS NULL OR b.status = $3::inventory.batch_status)
        AND ($4::text IS NULL OR m.name ILIKE '%' || $4 || '%' OR b.batch_no ILIKE '%' || $4 || '%')
      ORDER BY b.expiry_date ASC
      LIMIT $5 OFFSET $6`,
    [req.branchId || null, req.query.medicineId || null, req.query.status || null, req.query.search || null, pageSize, offset],
  );
  const total = await query(
    `SELECT count(*) AS count FROM inventory.batches b
       JOIN inventory.medicines m ON m.medicine_id = b.medicine_id
      WHERE ($1::bigint IS NULL OR b.branch_id = $1)
        AND ($2::text IS NULL OR m.name ILIKE '%' || $2 || '%' OR b.batch_no ILIKE '%' || $2 || '%')`,
    [req.branchId || null, req.query.search || null],
  );
  return paginated(res, rows, Number(total.rows[0].count), page, pageSize);
});

/** Manual batch entry (stock arrives through the ledger, never by direct update). */
export const create = asyncHandler(async (req, res) => {
  const result = await withTransaction({ ...req.context, branchId: req.branchId }, async (client) => {
    await client.query('SELECT auth.fn_require_permission($1, $2, $3, $4)', [
      'batches',
      'create',
      req.branchId,
      req.user.userId,
    ]);
    const qty = Number(req.body.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw Object.assign(new Error('Quantity must be greater than zero'), { status: 400 });
    }

    // MRP is a label price: it belongs to the medicine, never to a quantity or a
    // delivery. The batch inherits the catalogue MRP instead of asking for it.
    const batchNo = String(req.body.batch_no || '').trim() || (await nextBatchNo(client.query.bind(client), req.body.medicine_id));
    if (!batchNo) throw Object.assign(new Error('Medicine not found'), { status: 404 });

    // A batch number identifies one manufacturing lot; the same number arriving
    // with a different expiry would silently split the lot, so refuse it.
    const clash = await client.query(
      `SELECT expiry_date FROM inventory.batches
         WHERE medicine_id = $1 AND branch_id = $2 AND batch_no = $3 AND expiry_date <> $4
         LIMIT 1`,
      [req.body.medicine_id, req.branchId, batchNo, req.body.expiry_date],
    );
    if (clash.rows[0]) {
      throw Object.assign(
        new Error(`Batch ${batchNo} already exists with expiry ${new Date(clash.rows[0].expiry_date).toISOString().slice(0, 10)}`),
        { status: 409 },
      );
    }
    const batch = await client.query(
      `INSERT INTO inventory.batches (medicine_id, branch_id, location_id, supplier_id, batch_no,
          mfg_date, expiry_date, qty_on_hand, qty_received, cost_price, mrp, status, created_by)
       SELECT $1,$2,$3,$4,$5,$6,$7,0,0,
              coalesce(nullif($8::numeric, 0), m.mrp),
              coalesce(nullif(m.mrp, 0), $10::numeric),'active',$9
         FROM inventory.medicines m WHERE m.medicine_id = $1
       ON CONFLICT (medicine_id, branch_id, batch_no, expiry_date)
       DO UPDATE SET cost_price = EXCLUDED.cost_price, mrp = EXCLUDED.mrp
       RETURNING batch_id, batch_no, mrp`,
      [
        req.body.medicine_id,
        req.branchId,
        req.body.location_id || null,
        req.body.supplier_id || null,
        batchNo,
        req.body.mfg_date,
        req.body.expiry_date,
        req.body.cost_price || 0,
        req.user.userId,
        req.body.mrp || 0,
      ],
    );
    // The first batch of a medicine carries the label MRP into the catalogue, so
    // every later batch receives it automatically.
    await client.query(
      `UPDATE inventory.medicines SET mrp = $2 WHERE medicine_id = $1 AND mrp = 0 AND $2 > 0`,
      [req.body.medicine_id, req.body.mrp || 0],
    );
    if (!batch.rows[0]) throw Object.assign(new Error('Medicine not found'), { status: 404 });

    await client.query(
      `INSERT INTO inventory.stock_ledger (batch_id, medicine_id, branch_id, movement_type,
          qty_change, unit_cost, reference_type, notes, created_by)
       VALUES ($1,$2,$3,'receipt',$4,$5,'manual',$6,$7)`,
      [
        batch.rows[0].batch_id,
        req.body.medicine_id,
        req.branchId,
        qty,
        batch.rows[0].mrp,
        req.body.notes || 'Manual batch entry',
        req.user.userId,
      ],
    );
    return batch.rows[0];
  });
  return created(res, result);
});

export const available = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT coalesce(sum(qty_on_hand), 0) AS available, min(expiry_date) AS earliest_expiry
       FROM inventory.batches
      WHERE medicine_id = $1 AND branch_id = $2 AND status = 'active'
        AND qty_on_hand > 0 AND expiry_date >= CURRENT_DATE`,
    [req.query.medicineId, req.branchId],
  );
  return ok(res, rows[0]);
});

export const fefoPreview = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT batch_id, batch_no, expiry_date, qty_taken, unit_cost, mrp
       FROM inventory.fn_fefo_allocate($1, $2, $3::numeric, CURRENT_DATE, false)`,
    [req.query.medicineId, req.branchId, req.query.qty],
  );
  return ok(res, rows);
});

export const quarantine = asyncHandler(async (req, res) => {
  const result = await expiryService.quarantineBatch({
    batchId: Number(req.params.id),
    reason: req.body.reason,
    context: req.context,
    branchId: req.branchId,
  });
  return ok(res, result);
});

export const expiryBuckets = asyncHandler(async (req, res) =>
  ok(res, await expiryService.expiryBuckets({ branchId: req.branchId })),
);

export const expiring = asyncHandler(async (req, res) =>
  ok(
    res,
    await expiryService.expiringBatches({
      branchId: req.branchId,
      bucket: req.query.bucket || null,
      limit: Number(req.query.limit) || 100,
      offset: Number(req.query.offset) || 0,
    }),
  ),
);

export const suggestedDiscounts = asyncHandler(async (req, res) =>
  ok(res, await expiryService.suggestDiscounts({ branchId: req.branchId, days: Number(req.query.days) || 60 })),
);
