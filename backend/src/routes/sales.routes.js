import { Router } from 'express';
import * as controller from '../controllers/sales.controller.js';
import { requirePermission } from '../middleware/permission.middleware.js';
import { resolveBranch } from '../middleware/scope.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { writeLimiter } from '../middleware/rateLimit.middleware.js';
import { query } from '../config/db.config.js';
import { asyncHandler } from '../middleware/error.middleware.js';
import { ok } from '../utils/response.helper.js';

const router = Router();

router.use(resolveBranch({ required: false }), writeLimiter);

router.post(
  '/',
  requirePermission('sales', 'create'),
  validate({ body: { items: 'array' } }),
  controller.create,
);
router.get('/availability', requirePermission('sales', 'view'), controller.availability);
router.get('/preview', requirePermission('sales', 'create'), controller.preview);

// Must stay above '/:id', otherwise 'customers' is parsed as an invoice id.
router.get(
  '/customers',
  requirePermission('sales', 'view'),
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `SELECT customer_id, code, name, phone, email, is_patient
         FROM sales.customers
        WHERE ($1::text IS NULL OR name ILIKE '%' || $1 || '%' OR phone ILIKE '%' || $1 || '%')
        ORDER BY name
        LIMIT 100`,
      [req.query.search || null],
    );
    return ok(res, rows);
  }),
);

export default router;
