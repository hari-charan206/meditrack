import { Router } from 'express';
import * as controller from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { loginLimiter } from '../middleware/rateLimit.middleware.js';
import { validate } from '../middleware/validate.middleware.js';

const router = Router();

router.post('/login', loginLimiter, validate({ body: { username: 'string:3:60', password: 'string:8:200' } }), controller.login);
router.post('/refresh', controller.refresh);
router.post('/logout', controller.logout);
router.post('/forgot-password', loginLimiter, validate({ body: { username: 'string:3:60' } }), controller.forgotPassword);
router.get('/me', authenticate, controller.me);
router.post(
  '/change-password',
  authenticate,
  validate({ body: { currentPassword: 'string:8:200', newPassword: 'string:8:200' } }),
  controller.changePassword,
);

export default router;
