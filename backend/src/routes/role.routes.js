import { Router } from 'express';
import * as controller from '../controllers/role.controller.js';
import { requirePermission } from '../middleware/permission.middleware.js';
import { validate } from '../middleware/validate.middleware.js';

const router = Router();

router.get('/', requirePermission('permissions', 'view'), controller.list);
router.get('/:id', requirePermission('permissions', 'view'), controller.get);
router.post('/', requirePermission('permissions', 'create'), validate({ body: { name: 'string:2:60:required' } }), controller.create);
router.patch('/:id', requirePermission('permissions', 'edit'), controller.update);
router.put('/:id/permissions', requirePermission('permissions', 'edit'), controller.setPermissions);
router.post('/:id/clone', requirePermission('permissions', 'create'), validate({ body: { name: 'string:2:60:required' } }), controller.clone);

export default router;
