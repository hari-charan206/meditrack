import { useEffect, useState } from 'react';
import PageHeader from '../../components/common/PageHeader.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Modal from '../../components/common/Modal.jsx';
import { purchases, batches } from '../../api/index.js';
import { useToast } from '../../context/ToastContext.jsx';
import { usePermissions } from '../../context/PermissionContext.jsx';

const today = () => new Date().toISOString().slice(0, 10);

export default function GoodsReceiptPage() {
  const toast = useToast();
  const { can } = usePermissions();
  const [receipts, setReceipts] = useState([]);
  const [poOptions, setPoOptions] = useState([]);
  const [open, setOpen] = useState(false);
  const [po, setPo] = useState(null);
  const [form, setForm] = useState({ po_id: '', invoice_no: '', notes: '', lines: [] });
  const [busy, setBusy] = useState(false);

  function loadReceipts() {
    purchases.receipts().then((result) => setReceipts(result.data)).catch(() => {});
  }

  useEffect(() => {
    loadReceipts();
    Promise.all([
      purchases.purchaseOrders({ status: 'approved', pageSize: 100 }).catch(() => ({ data: [] })),
      purchases.purchaseOrders({ status: 'partially_received', pageSize: 100 }).catch(() => ({ data: [] })),
    ])
      .then(([approved, partial]) => setPoOptions([...(approved.data || []), ...(partial.data || [])]))
      .catch(() => {});
  }, []);

  async function choosePo(poId) {
    setForm({ po_id: poId, invoice_no: '', notes: '', lines: [] });
    setPo(null);
    if (!poId) return;
    try {
      const result = await purchases.purchaseOrder(poId);
      const detail = result.data;
      setPo(detail);
      const lines = await Promise.all(
        (detail.items || []).map(async (item) => {
          let batchNo = '';
          try {
            const suggestion = await batches.nextNo(item.medicine_id);
            batchNo = suggestion.data?.batch_no || '';
          } catch {
            batchNo = '';
          }
          return {
            po_item_id: item.po_item_id,
            medicine_id: item.medicine_id,
            medicine_name: item.medicine_name,
            unit_cost: Number(item.unit_cost),
            qty: Math.max(0, Number(item.qty_ordered) - Number(item.qty_received)),
            batch_no: batchNo,
            mfg_date: today(),
            expiry_date: '',
            cost_price: Number(item.unit_cost),
            mrp: '',
          };
        }),
      );
      setForm((prev) => ({ ...prev, lines }));
    } catch (error) {
      toast.error(error.message);
    }
  }

  function setLine(index, patch) {
    setForm((prev) => ({
      ...prev,
      lines: prev.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)),
    }));
  }

  async function submit(event) {
    event.preventDefault();
    if (!po) return;
    setBusy(true);
    try {
      await purchases.createReceipt({
        supplier_id: po.supplier_id,
        po_id: po.po_id,
        invoice_no: form.invoice_no || null,
        notes: form.notes || null,
        items: form.lines
          .filter((line) => Number(line.qty) > 0)
          .map((line) => ({
            po_item_id: line.po_item_id,
            medicine_id: line.medicine_id,
            batch_no: line.batch_no,
            mfg_date: line.mfg_date,
            expiry_date: line.expiry_date,
            qty: Number(line.qty),
            cost_price: Number(line.cost_price),
            ...(line.mrp === '' ? {} : { mrp: Number(line.mrp) }),
          })),
      });
      toast.success('Goods receipt recorded');
      setOpen(false);
      setPo(null);
      setForm({ po_id: '', invoice_no: '', notes: '', lines: [] });
      loadReceipts();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  const ready =
    po &&
    form.lines.some(
      (line) => Number(line.qty) > 0 && line.batch_no && line.mfg_date && line.expiry_date,
    );

  const columns = [
    { key: 'grn_no', label: 'GRN', render: (row) => <span className="mono">{row.grn_no}</span> },
    { key: 'received_at', label: 'Received', render: (row) => new Date(row.received_at).toLocaleString('en-IN') },
    { key: 'supplier_name', label: 'Supplier' },
    { key: 'supplier_invoice_no', label: 'Invoice', render: (row) => <span className="mono">{row.supplier_invoice_no || '—'}</span> },
    { key: 'total_value', label: 'Value', align: 'right', render: (row) => `₹${Number(row.total_value).toLocaleString('en-IN')}` },
    { key: 'received_by_name', label: 'Received by', render: (row) => row.received_by_name || '—' },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Purchasing"
        title="Goods received"
        subtitle="Batches are created from receipts; stock only moves through the ledger."
        actions={
          can('goods_receipt', 'create') && (
            <button type="button" className="btn btn-primary" onClick={() => { setOpen(true); setPo(null); setForm({ po_id: '', invoice_no: '', notes: '', lines: [] }); }}>
              Post goods receipt
            </button>
          )
        }
      />
      <div className="glass panel">
        <DataTable columns={columns} rows={receipts} rowKey="grn_id" compact empty="No receipts yet." />
      </div>

      <Modal open={open} title="Post a goods receipt" subtitle="Cross-check the delivered quantities and batch dates before you commit" onClose={() => setOpen(false)}>
        <form onSubmit={submit}>
          <div className="field">
            <span className="field-label">Purchase order</span>
            <select className="select" value={form.po_id} onChange={(event) => choosePo(event.target.value)} required>
              <option value="">Choose…</option>
              {poOptions.map((option) => (
                <option key={option.po_id} value={option.po_id}>{option.po_no} — {option.supplier_name}</option>
              ))}
            </select>
          </div>

          {po && (
            <div className="stack" style={{ gap: 12 }}>
              {form.lines.map((line, index) => (
                <div key={line.po_item_id} className="glass panel" style={{ padding: 12 }}>
                  <div className="row-between" style={{ marginBottom: 8 }}>
                    <strong>{line.medicine_name}</strong>
                    <span className="small muted">ordered {Number(line.unit_cost).toLocaleString('en-IN')}/unit</span>
                  </div>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <label className="field" style={{ flex: '1 1 130px' }}>
                      <span className="field-label">Batch no</span>
                      <input className="input" value={line.batch_no} onChange={(event) => setLine(index, { batch_no: event.target.value })} required />
                    </label>
                    <label className="field" style={{ flex: '1 1 120px' }}>
                      <span className="field-label">Mfg date</span>
                      <input className="input" type="date" value={line.mfg_date} onChange={(event) => setLine(index, { mfg_date: event.target.value })} required />
                    </label>
                    <label className="field" style={{ flex: '1 1 120px' }}>
                      <span className="field-label">Expiry</span>
                      <input className="input" type="date" value={line.expiry_date} onChange={(event) => setLine(index, { expiry_date: event.target.value })} required />
                    </label>
                    <label className="field" style={{ flex: '0 1 80px' }}>
                      <span className="field-label">Qty</span>
                      <input className="input" type="number" min="0" value={line.qty} onChange={(event) => setLine(index, { qty: event.target.value })} required />
                    </label>
                    <label className="field" style={{ flex: '0 1 90px' }}>
                      <span className="field-label">Cost</span>
                      <input className="input" type="number" step="0.01" value={line.cost_price} onChange={(event) => setLine(index, { cost_price: event.target.value })} required />
                    </label>
                    <label className="field" style={{ flex: '0 1 90px' }}>
                      <span className="field-label">MRP</span>
                      <input className="input" type="number" step="0.01" value={line.mrp} onChange={(event) => setLine(index, { mrp: event.target.value })} placeholder="auto" />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="field">
            <span className="field-label">Supplier invoice no</span>
            <input className="input" value={form.invoice_no} onChange={(event) => setForm({ ...form, invoice_no: event.target.value })} placeholder="Optional" />
          </div>
          <div className="field">
            <span className="field-label">Note</span>
            <textarea className="textarea" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy || !ready}>Post receipt</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
