import { Router } from 'express';
import * as controller from '../controllers/medicine.controller.js';
import { requirePermission } from '../middleware/permission.middleware.js';
import { resolveBranch } from '../middleware/scope.middleware.js';
import { validate } from '../middleware/validate.middleware.js';

const router = Router();

router.use(resolveBranch());

router.get('/', requirePermission('medicines', 'view'), controller.list);
router.get('/meta', requirePermission('medicines', 'view'), controller.meta);
router.get('/:id', requirePermission('medicines', 'view'), controller.get);
router.post('/', requirePermission('medicines', 'create'), validate({ body: { sku: 'string:2:30:required', name: 'string:2:150:required' } }), controller.create);
router.patch('/:id', requirePermission('medicines', 'edit'), controller.update);

export default router;
