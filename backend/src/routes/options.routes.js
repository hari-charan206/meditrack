import { Router } from 'express';
import { asyncHandler } from '../middleware/error.middleware.js';
import { ok } from '../utils/response.helper.js';
import { query } from '../config/db.config.js';
import { requirePermission } from '../middleware/permission.middleware.js';

const router = Router();

router.get('/reports/options/categories', requirePermission('reports', 'view'), asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT category_id, name FROM inventory.categories WHERE is_active ORDER BY name`,
  );
  res.json({ ok: true, data: rows });
}));

router.get('/reports/options/suppliers', requirePermission('reports', 'view'), asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT supplier_id, name FROM inventory.suppliers WHERE is_active ORDER BY name`,
  );
  res.json({ ok: true, data: rows });
}));

router.get('/reports/options/cashiers', requirePermission('reports', 'view'), asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT u.user_id, u.name, u.email FROM auth.users u WHERE u.is_active ORDER BY u.name`,
  );
  res.json({ ok: true, data: rows });
}));

export default router;
