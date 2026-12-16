import { Router } from 'express';
import * as controller from '../controllers/permission.controller.js';
import { requirePermission } from '../middleware/permission.middleware.js';
import { validate } from '../middleware/validate.middleware.js';

const router = Router();

router.get('/catalogue', requirePermission('permissions', 'view'), controller.catalogue);
router.get('/users/:userId/effective', requirePermission('permissions', 'view'), controller.effective);
router.get('/users/:userId/overrides', requirePermission('permissions', 'view'), controller.overrides);
router.post(
  '/users/:userId/grant',
  requirePermission('permissions', 'edit'),
  validate({ body: { resource: 'string:2:40', action: 'string:3:10', reason: 'string:5:500' } }),
  controller.grant,
);
router.post(
  '/users/:userId/revoke',
  requirePermission('permissions', 'edit'),
  validate({ body: { reason: 'string:5:500' } }),
  controller.revoke,
);
router.post('/users/:userId/revoke-all', requirePermission('permissions', 'edit'), controller.revokeAll);
router.post('/users/:userId/limits', requirePermission('permissions', 'edit'), controller.setLimit);
router.post('/field-visibility', requirePermission('permissions', 'edit'), controller.setFieldVisibility);

export default router;
