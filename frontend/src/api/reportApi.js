import { api } from './index.js';

export const reportApi = {
  dashboard(query) { return api.get('/reports/dashboard', { query }); },

  salesRollup(query) { return api.get('/reports/sales-rollup', { query }); },
  demandTrend(query) { return api.get('/reports/demand-trend', { query }); },
  fefoCompliance(query) { return api.get('/reports/fefo-compliance', { query }); },
  expiryLoss(query) { return api.get('/reports/expiry-loss', { query }); },
  supplierPerformance(query) { return api.get('/reports/supplier-performance', { query }); },
  stockTurnover(query) { return api.get('/reports/stock-turnover', { query }); },
  categoryTree(query) { return api.get('/reports/category-tree', { query }); },
  abc(query) { return api.get('/reports/abc', { query }); },

  // The five custom reports.
  expiryReport(query) { return api.get('/reports/expiry-report', { query }); },
  stockMovementReport(query) { return api.get('/reports/stock-movement', { query }); },
  salesReport(query) { return api.get('/reports/sales-report', { query }); },
  purchaseGrnReport(query) { return api.get('/reports/purchase-grn', { query }); },
  adjustmentLossReport(query) { return api.get('/reports/adjustment-loss', { query }); },

  // Lightweight read-only helpers used by the report filter dropdowns.
  categories() { return api.get('/reports/options/categories'); },
  suppliers() { return api.get('/reports/options/suppliers'); },
  cashiers() { return api.get('/reports/options/cashiers'); },

  topMedicines(query) { return api.get('/reports/top-medicines', { query }); },
  expiryBuckets(query) { return api.get('/reports/expiry-buckets', { query }); },
  trend(query) { return api.get('/reports/trend', { query }); },
  monthlyReport(query) { return api.get('/reports/monthly', { query }); },
  exportUrl(kind) { return `/api/reports/export/${kind}`; },
};

export { reportApi as reports };
export { reportApi as dashboard };
export { reportApi as stockTurnover };
export { reportApi as topMedicines };
export { reportApi as expiryBuckets };
export { reportApi as trend };
export { reportApi as monthlyReport };
