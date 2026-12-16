import { Router } from 'express';
import * as controller from '../controllers/user.controller.js';
import { requirePermission } from '../middleware/permission.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { writeLimiter } from '../middleware/rateLimit.middleware.js';

const router = Router();

router.get('/', requirePermission('users', 'view'), controller.list);
router.get('/branches', controller.branches);
router.get('/:id', requirePermission('users', 'view'), controller.get);
router.post(
  '/',
  requirePermission('users', 'create'),
  writeLimiter,
  validate({
    body: {
      username: 'string:3:40:required',
      email: 'email:required',
      full_name: 'string:2:120:required',
      password: 'string:8:200:required',
      role_id: 'int:1:required',
    },
  }),
  controller.create,
);
router.patch('/:id', requirePermission('users', 'edit'), writeLimiter, controller.update);
router.post('/:id/deactivate', requirePermission('users', 'edit'), writeLimiter, controller.deactivate);
router.post('/:id/reactivate', requirePermission('users', 'edit'), writeLimiter, controller.reactivate);
router.post('/:id/reset-password', requirePermission('users', 'edit'), writeLimiter, controller.resetPassword);

export default router;
