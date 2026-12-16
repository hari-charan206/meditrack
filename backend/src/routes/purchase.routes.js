import { Router } from 'express';
import * as controller from '../controllers/purchase.controller.js';
import { requirePermission } from '../middleware/permission.middleware.js';
import { resolveBranch } from '../middleware/scope.middleware.js';
import { validate } from '../middleware/validate.middleware.js';

const router = Router();

router.use(resolveBranch());
router.get('/suggestions', requirePermission('purchase_orders', 'view'), controller.suggestions);
router.get('/orders', requirePermission('purchase_orders', 'view'), controller.orders);
router.get('/orders/:id', requirePermission('purchase_orders', 'view'), controller.order);
router.post('/orders', requirePermission('purchase_orders', 'create'), validate({ body: { supplier_id: 'int:1', items: 'array' } }), controller.createOrder);
router.post('/orders/:id/approve', requirePermission('purchase_orders', 'approve'), controller.approveOrder);
router.get('/grn', requirePermission('goods_receipt', 'view'), controller.grns);
router.post('/grn', requirePermission('goods_receipt', 'create'), validate({ body: { supplier_id: 'int:1', items: 'array' } }), controller.receive);
router.get('/forecast', requirePermission('reports', 'view'), controller.forecast);
router.get('/forecast/:medicineId', requirePermission('reports', 'view'), controller.forecastOne);

export default router;
