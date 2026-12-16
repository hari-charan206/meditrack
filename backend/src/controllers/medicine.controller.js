import { query } from '../config/db.config.js';
import { asyncHandler } from '../middleware/error.middleware.js';
import { ok, created, paginated, pagination } from '../utils/response.helper.js';
import { appConfig } from '../config/app.config.js';
import * as interactionService from '../services/interaction.service.js';

export const list = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = pagination(req, appConfig);
  const search = req.query.search?.trim() || null;
  const branchId = req.branchId || null;

  const { rows } = await query(
    `SELECT m.medicine_id, m.sku, m.barcode, m.name, m.strength, m.dosage_form, m.schedule,
            m.reorder_point, m.is_active, g.name AS generic_name, c.name AS category_name,
            mf.name AS manufacturer_name,
            coalesce((SELECT sum(b.qty_on_hand) FROM inventory.batches b
                       WHERE b.medicine_id = m.medicine_id AND b.status = 'active'
                         AND b.expiry_date >= CURRENT_DATE
                         AND ($3::bigint IS NULL OR b.branch_id = $3)), 0) AS available,
            (SELECT min(b.expiry_date) FROM inventory.batches b
              WHERE b.medicine_id = m.medicine_id AND b.qty_on_hand > 0
                AND ($3::bigint IS NULL OR b.branch_id = $3)) AS earliest_expiry,
            round(coalesce((SELECT sum(b.qty_on_hand * b.mrp) FROM inventory.batches b
                       WHERE b.medicine_id = m.medicine_id
                         AND ($3::bigint IS NULL OR b.branch_id = $3)), 0), 2) AS stock_value_mrp,
            m.mrp AS catalogue_mrp,
            coalesce(nullif(m.mrp, 0), (SELECT max(b.mrp) FROM inventory.batches b
                       WHERE b.medicine_id = m.medicine_id AND b.status = 'active'
                         AND ($3::bigint IS NULL OR b.branch_id = $3)), 0) AS mrp
       FROM inventory.medicines m
       LEFT JOIN inventory.generic_names g ON g.generic_id = m.generic_id
       LEFT JOIN inventory.categories c ON c.category_id = m.category_id
       LEFT JOIN inventory.manufacturers mf ON mf.manufacturer_id = m.manufacturer_id
      WHERE ($1::text IS NULL OR m.name % $1 OR m.sku ILIKE $2 OR g.name ILIKE $2 OR m.barcode = $1)
        AND ($4::boolean IS NULL OR m.is_active = $4)
      ORDER BY m.name
      LIMIT $5 OFFSET $6`,
    [
      search,
      search ? `%${search}%` : null,
      branchId,
      req.query.active === undefined ? null : req.query.active === 'true',
      pageSize,
      offset,
    ],
  );

  const total = await query(
    `SELECT count(*) AS count FROM inventory.medicines m
       LEFT JOIN inventory.generic_names g ON g.generic_id = m.generic_id
      WHERE ($1::text IS NULL OR m.name % $1 OR m.sku ILIKE $2 OR g.name ILIKE $2 OR m.barcode = $1)`,
    [search, search ? `%${search}%` : null],
  );

  return paginated(res, rows, Number(total.rows[0].count), page, pageSize);
});

export const get = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT m.*, g.name AS generic_name, c.name AS category_name, mf.name AS manufacturer_name
       FROM inventory.medicines m
       LEFT JOIN inventory.generic_names g ON g.generic_id = m.generic_id
       LEFT JOIN inventory.categories c ON c.category_id = m.category_id
       LEFT JOIN inventory.manufacturers mf ON mf.manufacturer_id = m.manufacturer_id
      WHERE m.medicine_id = $1`,
    [req.params.id],
  );
  if (!rows[0]) return res.status(404).json({ ok: false, error: { message: 'Medicine not found' } });

  const batches = await query(
    `SELECT batch_id, batch_no, branch_id, expiry_date, qty_on_hand, mrp, status,
            (expiry_date - CURRENT_DATE) AS days_to_expiry
       FROM inventory.batches WHERE medicine_id = $1 ORDER BY expiry_date`,
    [req.params.id],
  );
  return ok(res, { ...rows[0], batches: batches.rows });
});

export const create = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `INSERT INTO inventory.medicines (sku, barcode, name, generic_id, category_id, manufacturer_id,
        strength, dosage_form, schedule, base_unit_id, units_per_pack, reorder_point, reorder_qty,
        gst_rate, mrp, hsn_code, storage_notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
     RETURNING medicine_id, sku, name`,
    [
      req.body.sku,
      req.body.barcode || null,
      req.body.name,
      req.body.generic_id || null,
      req.body.category_id || null,
      req.body.manufacturer_id || null,
      req.body.strength || null,
      req.body.dosage_form || null,
      req.body.schedule || 'none',
      req.body.base_unit_id || null,
      req.body.units_per_pack || 1,
      req.body.reorder_point || 0,
      req.body.reorder_qty || 0,
      req.body.gst_rate ?? 12,
      req.body.mrp || 0,
      req.body.hsn_code || null,
      req.body.storage_notes || null,
    ],
  );
  return created(res, rows[0]);
});

export const update = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `UPDATE inventory.medicines SET
        name = coalesce($2, name), barcode = coalesce($3, barcode),
        generic_id = coalesce($4, generic_id), category_id = coalesce($5, category_id),
        manufacturer_id = coalesce($6, manufacturer_id), strength = coalesce($7, strength),
        dosage_form = coalesce($8, dosage_form), schedule = coalesce($9, schedule),
        reorder_point = coalesce($10, reorder_point), reorder_qty = coalesce($11, reorder_qty),
        gst_rate = coalesce($12, gst_rate), mrp = coalesce($15, mrp), is_active = coalesce($13, is_active),
        storage_notes = coalesce($14, storage_notes)
      WHERE medicine_id = $1 RETURNING medicine_id, name`,
    [
      req.params.id,
      req.body.name || null,
      req.body.barcode || null,
      req.body.generic_id || null,
      req.body.category_id || null,
      req.body.manufacturer_id || null,
      req.body.strength || null,
      req.body.dosage_form || null,
      req.body.schedule || null,
      req.body.reorder_point ?? null,
      req.body.reorder_qty ?? null,
      req.body.gst_rate ?? null,
      req.body.is_active ?? null,
      req.body.storage_notes ?? null,
      req.body.mrp ?? null,
    ],
  );
  return ok(res, rows[0]);
});

export const substitutes = asyncHandler(async (req, res) =>
  ok(res, await interactionService.substitutes(Number(req.params.id))),
);

export const interactionRules = asyncHandler(async (req, res) =>
  ok(res, await interactionService.listRules({ limit: Number(req.query.limit) || 100 })),
);

export const createInteractionRule = asyncHandler(async (req, res) =>
  created(
    res,
    await interactionService.createRule({
      medicineA: Number(req.body.medicine_a),
      medicineB: Number(req.body.medicine_b),
      severity: req.body.severity,
      description: req.body.description,
      management: req.body.management,
      actor: req.user.userId,
    }),
  ),
);

export const meta = asyncHandler(async (req, res) => {
  const [generics, categories, manufacturers, units] = await Promise.all([
    query('SELECT generic_id, name FROM inventory.generic_names ORDER BY name'),
    query('SELECT category_id, code, name, parent_id FROM inventory.categories ORDER BY name'),
    query('SELECT manufacturer_id, name FROM inventory.manufacturers ORDER BY name'),
    query('SELECT unit_id, code, name FROM inventory.units ORDER BY name'),
  ]);
  return ok(res, {
    generics: generics.rows,
    categories: categories.rows,
    manufacturers: manufacturers.rows,
    units: units.rows,
  });
});
