import { Router } from 'express';
import * as controller from '../controllers/inventory.controller.js';
import { requirePermission } from '../middleware/permission.middleware.js';
import { resolveBranch } from '../middleware/scope.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { writeLimiter } from '../middleware/rateLimit.middleware.js';

const router = Router();

router.use(resolveBranch());

router.get('/overview', requirePermission('stock', 'view'), controller.overview);
router.get('/expiry', requirePermission('batches', 'view'), controller.expiry);
router.get('/expiry-buckets', requirePermission('batches', 'view'), controller.buckets);
router.get('/ledger', requirePermission('stock', 'view'), controller.ledger);
router.get('/reorder-suggestions', requirePermission('stock', 'view'), controller.reorderSuggestions);
router.get('/counts', requirePermission('stock', 'view'), controller.counts);

router.post('/adjust', requirePermission('stock', 'edit'), writeLimiter, validate({ body: { batch_id: 'int:1', qty_change: 'number', reason: 'string:5:300' } }), controller.adjust);
router.post('/write-off', requirePermission('expiry_writeoff', 'create'), writeLimiter, validate({ body: { batch_ids: 'array', reason: 'string:5:300' } }), controller.writeOff);

export default router;
