import { query } from '../config/db.config.js';
import { asyncHandler } from '../middleware/error.middleware.js';
import { ok, created } from '../utils/response.helper.js';

export const list = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT s.*, (SELECT count(*) FROM inventory.purchase_orders po WHERE po.supplier_id = s.supplier_id) AS orders,
            (SELECT round(coalesce(sum(grn.total_value), 0), 2) FROM inventory.goods_receipts grn
              WHERE grn.supplier_id = s.supplier_id) AS received_value
       FROM inventory.suppliers s
      WHERE ($1::text IS NULL OR s.name ILIKE '%' || $1 || '%' OR s.code ILIKE '%' || $1 || '%')
      ORDER BY s.name`,
    [req.query.search || null],
  );
  return ok(res, rows);
});

export const get = asyncHandler(async (req, res) => {
  const supplier = await query('SELECT * FROM inventory.suppliers WHERE supplier_id = $1', [req.params.id]);
  if (!supplier.rows[0]) return res.status(404).json({ ok: false, error: { message: 'Supplier not found' } });

  const prices = await query(
    `SELECT sp.price_id, sp.price, sp.valid_from, sp.valid_to, m.name AS medicine_name, m.sku
       FROM inventory.supplier_prices sp
       JOIN inventory.medicines m ON m.medicine_id = sp.medicine_id
      WHERE sp.supplier_id = $1 ORDER BY m.name, sp.valid_from DESC`,
    [req.params.id],
  );
  const performance = await query(
    'SELECT * FROM reports.v_supplier_performance WHERE supplier_id = $1',
    [req.params.id],
  );
  return ok(res, { ...supplier.rows[0], prices: prices.rows, performance: performance.rows[0] || null });
});

export const create = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `INSERT INTO inventory.suppliers (code, name, contact_person, phone, email, address, gstin, lead_time_days, payment_terms)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING supplier_id, code, name`,
    [
      req.body.code,
      req.body.name,
      req.body.contact_person || null,
      req.body.phone || null,
      req.body.email || null,
      req.body.address || null,
      req.body.gstin || null,
      req.body.lead_time_days || 7,
      req.body.payment_terms || null,
    ],
  );
  return created(res, rows[0]);
});

export const update = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `UPDATE inventory.suppliers SET
        name = coalesce($2, name), contact_person = coalesce($3, contact_person),
        phone = coalesce($4, phone), email = coalesce($5, email),
        address = coalesce($6, address), gstin = coalesce($7, gstin),
        lead_time_days = coalesce($8, lead_time_days), is_active = coalesce($9, is_active)
      WHERE supplier_id = $1 RETURNING supplier_id, name, is_active`,
    [
      req.params.id,
      req.body.name || null,
      req.body.contact_person || null,
      req.body.phone || null,
      req.body.email || null,
      req.body.address || null,
      req.body.gstin || null,
      req.body.lead_time_days ?? null,
      req.body.is_active ?? null,
    ],
  );
  return ok(res, rows[0]);
});

export const setPrice = asyncHandler(async (req, res) => {
  const price = await query(
    `UPDATE inventory.supplier_prices SET valid_to = CURRENT_DATE
      WHERE supplier_id = $1 AND medicine_id = $2 AND valid_to IS NULL`,
    [req.params.id, req.body.medicine_id],
  );
  const { rows } = await query(
    `INSERT INTO inventory.supplier_prices (supplier_id, medicine_id, price, valid_from)
     VALUES ($1,$2,$3,CURRENT_DATE) RETURNING price_id, price, valid_from`,
    [req.params.id, req.body.medicine_id, req.body.price],
  );
  return ok(res, { ...rows[0], superseded: price.rowCount });
});

export const performance = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM reports.v_supplier_performance ORDER BY supplier_name');
  return ok(res, rows);
});
