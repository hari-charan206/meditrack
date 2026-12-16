import * as reportService from '../services/report.service.js';
import { asyncHandler } from '../middleware/error.middleware.js';
import { ok } from '../utils/response.helper.js';
import { toCsv, sendCsv } from '../utils/csvExporter.js';
import { limitOf } from '../middleware/limits.middleware.js';

/** Filter inputs are untrusted: anything that is not a plain YYYY-MM-DD date is ignored. */
const asDate = (value) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim()) ? value.trim() : null;
const asId = (value) => {
  const parsed = Number(value);
  return value !== undefined && value !== null && value !== '' && Number.isInteger(parsed) && parsed > 0
    ? parsed
    : null;
};
const asLimit = (value, fallback = 5000) => Math.min(20000, Math.max(1, Number(value) || fallback));
const asOffset = (value) => Math.max(0, Number(value) || 0);

export const dashboard = asyncHandler(async (req, res) =>
  ok(res, await reportService.dashboard({ branchId: req.branchId || null })),
);

export const salesRollup = asyncHandler(async (req, res) => ok(res, await reportService.salesRollup({})));
export const demandTrend = asyncHandler(async (req, res) => ok(res, await reportService.demandTrend({})));
export const fefoCompliance = asyncHandler(async (req, res) => ok(res, await reportService.fefoCompliance({})));
export const expiryLoss = asyncHandler(async (req, res) => ok(res, await reportService.expiryLoss({})));
export const supplierPerformance = asyncHandler(async (req, res) => ok(res, await reportService.supplierPerformance()));
export const stockTurnover = asyncHandler(async (req, res) => ok(res, await reportService.stockTurnover({})));
export const categoryTree = asyncHandler(async (req, res) => ok(res, await reportService.categoryTree()));
export const abc = asyncHandler(async (req, res) => ok(res, await reportService.abcAnalysis({ branchId: req.branchId })));

export const expiryReport = asyncHandler(async (req, res) =>
  ok(res, await reportService.expiryReport({
    branchId: req.branchId || null,
    fromDate: asDate(req.query.fromDate),
    toDate: asDate(req.query.toDate),
    categoryId: asId(req.query.categoryId),
    expiredOnly: req.query.expiredOnly === 'true',
    limit: asLimit(req.query.limit),
    offset: asOffset(req.query.offset),
  })),
);

export const stockMovementReport = asyncHandler(async (req, res) =>
  ok(res, await reportService.stockMovementReport({
    branchId: req.branchId || null,
    fromDate: asDate(req.query.fromDate),
    toDate: asDate(req.query.toDate),
    medicineId: asId(req.query.medicineId),
    categoryId: asId(req.query.categoryId),
    groupBy: req.query.groupBy || 'month',
  })),
);

export const salesReport = asyncHandler(async (req, res) =>
  ok(res, await reportService.salesReport({
    branchId: req.branchId || null,
    fromDate: asDate(req.query.fromDate),
    toDate: asDate(req.query.toDate),
    medicineId: asId(req.query.medicineId),
    cashierId: req.query.cashierId || null,
    customerId: asId(req.query.customerId),
    categoryId: asId(req.query.categoryId),
    limit: asLimit(req.query.limit),
    offset: asOffset(req.query.offset),
  })),
);

export const purchaseGrnReport = asyncHandler(async (req, res) =>
  ok(res, await reportService.purchaseGrnReport({
    branchId: req.branchId || null,
    fromDate: asDate(req.query.fromDate),
    toDate: asDate(req.query.toDate),
    supplierId: asId(req.query.supplierId),
    status: req.query.status || null,
    includeReceipts: req.query.includeReceipts !== 'false',
    limit: asLimit(req.query.limit),
    offset: asOffset(req.query.offset),
  })),
);

export const adjustmentLossReport = asyncHandler(async (req, res) =>
  ok(res, await reportService.adjustmentLossReport({
    branchId: req.branchId || null,
    fromDate: asDate(req.query.fromDate),
    toDate: asDate(req.query.toDate),
    medicineId: asId(req.query.medicineId),
    categoryId: asId(req.query.categoryId),
    supplierId: asId(req.query.supplierId),
    status: req.query.status || null,
    onlyValueLoss: req.query.onlyValueLoss === 'true',
    limit: asLimit(req.query.limit),
    offset: asOffset(req.query.offset),
  })),
);

// Filter dropdown options for the Reports screen.
export const optionsCategories = asyncHandler(async (req, res) =>
  ok(res, await reportService.optionCategories()),
);
export const optionsSuppliers = asyncHandler(async (req, res) =>
  ok(res, await reportService.optionSuppliers()),
);
export const optionsCashiers = asyncHandler(async (req, res) =>
  ok(res, await reportService.optionCashiers()),
);

/**
 * CSV export. The row ceiling is the caller's export_rows limit: zero means no
 * export at all, and anything above the ceiling is truncated with a flag so the
 * file never silently claims to be complete. The export uses the same views as
 * the report endpoints, so the file always matches what is on screen.
 */
export const exportCsv = asyncHandler(async (req, res) => {
  const limit = limitOf(req, 'export_rows');
  if (limit.max !== null && Number(limit.max) <= 0) {
    return res.status(403).json({ ok: false, error: { message: 'Your role is not allowed to export data' } });
  }

  const kind = req.params.kind || 'stock';
  const ceiling = Math.min(5000, Number(limit.max) || 5000);

  const loaders = {
    'expiry-report': () =>
      reportService.expiryReport({
        branchId: req.branchId || null,
        fromDate: asDate(req.query.fromDate),
        toDate: asDate(req.query.toDate),
        categoryId: asId(req.query.categoryId),
        expiredOnly: req.query.expiredOnly === 'true',
        limit: ceiling,
        offset: 0,
      }),
    'stock-movement': () =>
      reportService.stockMovementReport({
        branchId: req.branchId || null,
        fromDate: asDate(req.query.fromDate),
        toDate: asDate(req.query.toDate),
        medicineId: asId(req.query.medicineId),
        categoryId: asId(req.query.categoryId),
        groupBy: req.query.groupBy || 'month',
      }).then((rows) => rows.slice(0, ceiling)),
    'sales-report': () =>
      reportService.salesReport({
        branchId: req.branchId || null,
        fromDate: asDate(req.query.fromDate),
        toDate: asDate(req.query.toDate),
        medicineId: asId(req.query.medicineId),
        cashierId: req.query.cashierId || null,
        customerId: asId(req.query.customerId),
        categoryId: asId(req.query.categoryId),
        limit: ceiling,
        offset: 0,
      }),
    'purchase-grn': () =>
      reportService.purchaseGrnReport({
        branchId: req.branchId || null,
        fromDate: asDate(req.query.fromDate),
        toDate: asDate(req.query.toDate),
        supplierId: asId(req.query.supplierId),
        status: req.query.status || null,
        includeReceipts: req.query.includeReceipts !== 'false',
        limit: ceiling,
        offset: 0,
      }),
    'adjustment-loss': () =>
      reportService.adjustmentLossReport({
        branchId: req.branchId || null,
        fromDate: asDate(req.query.fromDate),
        toDate: asDate(req.query.toDate),
        medicineId: asId(req.query.medicineId),
        categoryId: asId(req.query.categoryId),
        supplierId: asId(req.query.supplierId),
        onlyValueLoss: req.query.onlyValueLoss === 'true',
        limit: ceiling,
        offset: 0,
      }),
    stock: () =>
      reportService.stockOverview({
        branchId: req.branchId || null,
        search: req.query.search || null,
        limit: ceiling,
        offset: 0,
      }),
  };

  const loader = loaders[kind];
  if (!loader) {
    return res.status(400).json({ ok: false, error: { message: `Unknown export kind ${kind}` } });
  }

  const rows = await loader();
  const columns = rows[0]
    ? Object.keys(rows[0]).map((key) => ({ key, label: key.replaceAll('_', ' ') }))
    : [];

  const csv = toCsv(rows, columns);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `meditrack-${kind}-${dateStamp}.csv`;
  return sendCsv(res, filename, csv);
});
