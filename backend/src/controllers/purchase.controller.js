import * as reorderService from '../services/reorder.service.js';
import * as forecastService from '../services/forecast.service.js';
import { asyncHandler } from '../middleware/error.middleware.js';
import { ok, created } from '../utils/response.helper.js';

export const suggestions = asyncHandler(async (req, res) => {
  if (!req.branchId) return ok(res, []);
  return ok(res, await reorderService.suggestions({ branchId: req.branchId }));
});

export const orders = asyncHandler(async (req, res) =>
  ok(
    res,
    await reorderService.listPurchaseOrders({
      branchId: req.branchId || null,
      status: req.query.status || null,
      limit: Number(req.query.pageSize) || 50,
      offset: ((Number(req.query.page) || 1) - 1) * (Number(req.query.pageSize) || 50),
    }),
  ),
);

export const order = asyncHandler(async (req, res) => {
  const po = await reorderService.getPurchaseOrder(Number(req.params.id));
  if (!po) return res.status(404).json({ ok: false, error: { message: 'Purchase order not found' } });
  return ok(res, po);
});

export const createOrder = asyncHandler(async (req, res) => {
  const result = await reorderService.createPurchaseOrder({
    context: req.context,
    branchId: req.branchId,
    supplierId: req.body.supplier_id,
    items: req.body.items,
    expectedAt: req.body.expected_at || null,
    notes: req.body.notes || null,
    approvalId: req.body.approval_id || null,
  });
  return result.status === 'pending_approval' ? res.status(202).json({ ok: true, data: result }) : created(res, result);
});

export const approveOrder = asyncHandler(async (req, res) =>
  ok(res, await reorderService.approvePurchaseOrder({ poId: Number(req.params.id), actor: req.user.userId, branchId: req.branchId })),
);

export const receive = asyncHandler(async (req, res) => {
  const result = await reorderService.receiveGoods({
    context: req.context,
    branchId: req.branchId,
    supplierId: req.body.supplier_id,
    items: req.body.items,
    poId: req.body.po_id || null,
    invoiceNo: req.body.invoice_no || null,
    invoiceDate: req.body.invoice_date || null,
    notes: req.body.notes || null,
  });
  return created(res, result);
});

export const grns = asyncHandler(async (req, res) => {
  const { query } = await import('../config/db.config.js');
  const { rows } = await query(
    `SELECT g.grn_id, g.grn_no, g.received_at, g.total_value, g.supplier_invoice_no,
            s.name AS supplier_name, b.code AS branch_code, u.full_name AS received_by_name
       FROM inventory.goods_receipts g
       JOIN inventory.suppliers s ON s.supplier_id = g.supplier_id
       JOIN inventory.branches b ON b.branch_id = g.branch_id
       LEFT JOIN auth.users u ON u.user_id = g.received_by
      WHERE ($1::bigint IS NULL OR g.branch_id = $1)
      ORDER BY g.received_at DESC LIMIT 100`,
    [req.branchId || null],
  );
  return ok(res, rows);
});

export const forecast = asyncHandler(async (req, res) =>
  ok(res, await forecastService.forecastAll({ branchId: req.branchId, horizonDays: Number(req.query.horizon) || 30 })),
);

export const forecastOne = asyncHandler(async (req, res) =>
  ok(
    res,
    await forecastService.forecast({
      medicineId: Number(req.params.medicineId),
      branchId: req.branchId,
      horizonDays: Number(req.query.horizon) || 30,
    }),
  ),
);
