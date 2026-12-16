import * as fefoService from '../services/fefo.service.js';
import { asyncHandler } from '../middleware/error.middleware.js';
import { ok, created, paginated, pagination } from '../utils/response.helper.js';
import { appConfig } from '../config/app.config.js';
import { buildInvoicePdf } from '../utils/pdfGenerator.js';

export const create = asyncHandler(async (req, res) => {
  const result = await fefoService.dispense({
    context: req.context,
    branchId: req.branchId,
    cashierId: req.user.userId,
    items: req.body.items,
    customerId: req.body.customer_id || null,
    paymentMode: req.body.payment_mode || 'cash',
    prescriptionId: req.body.prescription_id || null,
    notes: req.body.notes || null,
    approvalId: req.body.approval_id || null,
  });

  if (result.status === 'pending_approval') {
    return res.status(202).json({ ok: true, data: result });
  }
  return created(res, result);
});

export const list = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = pagination(req, appConfig);
  const rows = await fefoService.listSales({
    branchId: req.branchId || null,
    from: req.query.from || null,
    to: req.query.to || null,
    cashierId: req.user.scope === 'own' ? req.user.userId : req.query.cashierId || null,
    limit: pageSize,
    offset,
  });
  return paginated(res, rows, rows.length, page, pageSize);
});

export const get = asyncHandler(async (req, res) => {
  const sale = await fefoService.getSale({
    saleId: Number(req.params.id),
    saleDate: req.query.date || null,
    branchId: req.branchId || null,
  });
  if (!sale) return res.status(404).json({ ok: false, error: { message: 'Invoice not found' } });
  return ok(res, sale);
});

export const pdf = asyncHandler(async (req, res) => {
  const sale = await fefoService.getSale({
    saleId: Number(req.params.id),
    saleDate: req.query.date || null,
    branchId: req.branchId || null,
  });
  if (!sale) return res.status(404).json({ ok: false, error: { message: 'Invoice not found' } });

  const buffer = await buildInvoicePdf(sale, sale.items, {
    pharmacy: { name: sale.branch_name, address: sale.branch_address },
    customer: { name: sale.customer_name },
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${sale.invoice_no.replace(/\//g, '-')}.pdf"`);
  return res.send(buffer);
});

export const preview = asyncHandler(async (req, res) => {
  const rows = await fefoService.previewAllocation({
    medicineId: Number(req.query.medicineId),
    branchId: req.branchId,
    qty: Number(req.query.qty),
  });
  return ok(res, rows);
});

export const availability = asyncHandler(async (req, res) =>
  ok(
    res,
    await fefoService.availableStock({
      medicineId: Number(req.query.medicineId),
      branchId: req.branchId,
    }),
  ),
);
