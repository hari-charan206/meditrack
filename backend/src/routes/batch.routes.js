import { Router } from 'express';
import * as controller from '../controllers/batch.controller.js';
import { requirePermission } from '../middleware/permission.middleware.js';
import { resolveBranch } from '../middleware/scope.middleware.js';
import { validate } from '../middleware/validate.middleware.js';

const router = Router();

router.use(resolveBranch());

router.get('/', requirePermission('batches', 'view'), controller.list);
router.get('/next-no', requirePermission('batches', 'create'), controller.nextNo);
router.get('/available', requirePermission('batches', 'view'), controller.available);
router.get('/fefo-preview', requirePermission('sales', 'create'), controller.fefoPreview);
router.get('/expiry-buckets', requirePermission('batches', 'view'), controller.expiryBuckets);
router.get('/expiring', requirePermission('batches', 'view'), controller.expiring);
router.get('/suggested-discounts', requirePermission('batches', 'view'), controller.suggestedDiscounts);
router.post(
  '/',
  requirePermission('batches', 'create'),
  validate({ body: { medicine_id: 'int:1', batch_no: 'string:0:40', mfg_date: 'date', expiry_date: 'date', qty: 'number:1' } }),
  controller.create,
);
router.post('/:id/quarantine', requirePermission('batches', 'edit'), controller.quarantine);

export default router;
