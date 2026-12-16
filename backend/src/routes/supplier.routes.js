import { Router } from 'express';
import * as controller from '../controllers/supplier.controller.js';
import { requirePermission } from '../middleware/permission.middleware.js';
import { validate } from '../middleware/validate.middleware.js';

const router = Router();

router.get('/', requirePermission('suppliers', 'view'), controller.list);
router.get('/performance', requirePermission('suppliers', 'view'), controller.performance);
router.get('/:id', requirePermission('suppliers', 'view'), controller.get);
router.post('/', requirePermission('suppliers', 'create'), validate({ body: { code: 'string:2:20:required', name: 'string:2:120:required' } }), controller.create);
router.patch('/:id', requirePermission('suppliers', 'edit'), controller.update);
router.post('/:id/prices', requirePermission('suppliers', 'edit'), validate({ body: { medicine_id: 'int:1', price: 'number:0' } }), controller.setPrice);

export default router;
