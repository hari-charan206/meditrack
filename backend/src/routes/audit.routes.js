import { Router } from 'express';
import * as controller from '../controllers/audit.controller.js';
import { requirePermission } from '../middleware/permission.middleware.js';

const router = Router();

router.get('/', requirePermission('audit_logs', 'view'), controller.auditLog);
router.get('/permission-changes', requirePermission('audit_logs', 'view'), controller.permissionChanges);
router.get('/logins', requirePermission('audit_logs', 'view'), controller.logins);
router.get('/stats', requirePermission('audit_logs', 'view'), controller.stats);

export default router;
