import { Router } from 'express';
import * as controller from '../controllers/report.controller.js';
import { requirePermission } from '../middleware/permission.middleware.js';
import { resolveBranch } from '../middleware/scope.middleware.js';

const router = Router();

router.use(resolveBranch());
router.get('/dashboard', requirePermission('reports', 'view'), controller.dashboard);
router.get('/sales-rollup', requirePermission('reports', 'view'), controller.salesRollup);
router.get('/demand-trend', requirePermission('reports', 'view'), controller.demandTrend);
router.get('/fefo-compliance', requirePermission('reports', 'view'), controller.fefoCompliance);
router.get('/expiry-loss', requirePermission('reports', 'view'), controller.expiryLoss);
router.get('/supplier-performance', requirePermission('reports', 'view'), controller.supplierPerformance);
router.get('/stock-turnover', requirePermission('reports', 'view'), controller.stockTurnover);
router.get('/category-tree', requirePermission('reports', 'view'), controller.categoryTree);
router.get('/abc', requirePermission('reports', 'view'), controller.abc);

// The five new reports.
router.get('/expiry-report', requirePermission('reports', 'view'), controller.expiryReport);
router.get('/stock-movement', requirePermission('reports', 'view'), controller.stockMovementReport);
router.get('/sales-report', requirePermission('reports', 'view'), controller.salesReport);
router.get('/purchase-grn', requirePermission('reports', 'view'), controller.purchaseGrnReport);
router.get('/adjustment-loss', requirePermission('reports', 'view'), controller.adjustmentLossReport);

router.get('/export/:kind?', requirePermission('reports', 'export'), controller.exportCsv);
router.get('/options/categories', requirePermission('reports', 'view'), controller.optionsCategories);
router.get('/options/suppliers', requirePermission('reports', 'view'), controller.optionsSuppliers);
router.get('/options/cashiers', requirePermission('reports', 'view'), controller.optionsCashiers);

export default router;
