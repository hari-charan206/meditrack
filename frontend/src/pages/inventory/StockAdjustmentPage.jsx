import { useEffect, useState } from 'react';
import PageHeader from '../../components/common/PageHeader.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Modal from '../../components/common/Modal.jsx';
import { inventory, batches } from '../../api/index.js';
import { useToast } from '../../context/ToastContext.jsx';
import { usePermissions } from '../../context/PermissionContext.jsx';

const MODES = {
  adjust: { title: 'Adjust stock', subtitle: 'Positive adds stock, negative removes it' },
  writeoff: { title: 'Write off expired stock', subtitle: 'Expired batches leave stock and are recorded against the write-off' },
  supplier: { title: 'Return to supplier', subtitle: 'Unsellable stock goes back to the supplier and leaves the shelf' },
};

export default function StockAdjustmentPage() {
  const toast = useToast();
  const { can, branchId } = usePermissions();
  const [ledger, setLedger] = useState([]);
  const [batchOptions, setBatchOptions] = useState([]);
  const [expired, setExpired] = useState([]);
  const [mode, setMode] = useState(null);
  const [form, setForm] = useState({ batch_id: '', qty_change: '', reason: '', supplier: '', batch_ids: [] });
  const [busy, setBusy] = useState(false);

  const loadLedger = () => inventory.ledger({ limit: 40 }).then((res) => setLedger(res.data)).catch(() => {});

  useEffect(() => {
    loadLedger();
    batches.list({ pageSize: 80 }).then((res) => setBatchOptions(res.data)).catch(() => {});
    inventory.expiring({ bucket: 'expired' }).then((res) => setExpired(res.data)).catch(() => {});
  }, []);

  function open(nextMode) {
    setForm({ batch_id: '', qty_change: '', reason: '', supplier: '', batch_ids: [] });
    setMode(nextMode);
  }

  function toggleBatch(id) {
    setForm((prev) => ({
      ...prev,
      batch_ids: prev.batch_ids.includes(id) ? prev.batch_ids.filter((entry) => entry !== id) : [...prev.batch_ids, id],
    }));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      if (mode === 'adjust') {
        await inventory.adjust({
          batch_id: Number(form.batch_id),
          qty_change: Number(form.qty_change),
          reason: form.reason,
          branch_id: branchId || undefined,
        });
        toast.success('Stock adjusted');
      } else {
        const reason = mode === 'writeoff'
          ? form.reason || 'Expired stock write-off'
          : `${form.reason || 'Unsellable stock'} — returned to ${form.supplier || 'supplier'}`;
        const result = await inventory.writeOff({ batch_ids: form.batch_ids, reason });
        toast.success(result?.data?.status === 'pending_approval' ? 'Sent for approval' : 'Stock removed');
        setExpired([]);
        inventory.expiring({ bucket: 'expired' }).then((res) => setExpired(res.data)).catch(() => {});
      }
      setMode(null);
      loadLedger();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  const columns = [
    { key: 'created_at', label: 'At', render: (row) => new Date(row.created_at).toLocaleString('en-IN') },
    { key: 'batch_no', label: 'Batch', render: (row) => <span className="mono">{row.batch_no}</span> },
    { key: 'medicine_name', label: 'Medicine', render: (row) => <span>{row.medicine_name || '—'}</span> },
    { key: 'movement_type', label: 'Movement', render: (row) => <span className="small muted">{row.movement_type}</span> },
    { key: 'qty_change', label: 'Change', align: 'right', render: (row) => (row.qty_change >= 0 ? '+' : '') + Number(row.qty_change).toLocaleString('en-IN') },
    { key: 'balance_after', label: 'After', align: 'right', render: (row) => Number(row.balance_after).toLocaleString('en-IN') },
    { key: 'notes', label: 'Reason', render: (row) => <span className="small muted">{row.notes || row.reference_type || '—'}</span> },
  ];

  const actionable = can('stock', 'edit') || can('expiry_writeoff', 'create');
  const selectedQty = expired
    .filter((batch) => form.batch_ids.includes(batch.batch_id))
    .reduce((sum, batch) => sum + Number(batch.qty_on_hand || 0), 0);

  return (
    <>
      <PageHeader
        eyebrow="Inventory"
        title="Adjustments"
        subtitle="Cycle counts, damages, expired write-offs and supplier returns all settle into the same batch ledger."
        actions={
          actionable && (
            <div className="row" style={{ gap: 8 }}>
              {can('expiry_writeoff', 'create') && (
                <>
                  <button type="button" className="btn btn-ghost" onClick={() => open('supplier')}>Return to supplier</button>
                  <button type="button" className="btn btn-ghost" onClick={() => open('writeoff')}>Write off expired</button>
                </>
              )}
              {can('stock', 'edit') && (
                <button type="button" className="btn btn-primary" onClick={() => open('adjust')}>New adjustment</button>
              )}
            </div>
          )
        }
      />

      <div className="glass panel">
        <DataTable columns={columns} rows={ledger} rowKey="ledger_id" compact empty="No adjustments yet." />
      </div>

      <Modal open={mode === 'adjust'} title={MODES.adjust.title} subtitle={MODES.adjust.subtitle} onClose={() => setMode(null)}>
        <form onSubmit={submit}>
          <div className="field">
            <span className="field-label">Batch</span>
            <select className="select" value={form.batch_id} onChange={(event) => setForm({ ...form, batch_id: event.target.value })} required>
              <option value="">Choose…</option>
              {batchOptions.map((batch) => (
                <option key={batch.batch_id} value={batch.batch_id}>
                  {batch.medicine_name} · {batch.batch_no} · {batch.qty_on_hand} on hand
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <span className="field-label">Quantity change</span>
            <input className="input" type="number" step="1" value={form.qty_change} onChange={(event) => setForm({ ...form, qty_change: event.target.value })} placeholder="e.g. 5 or -3" required />
          </div>
          <div className="field">
            <span className="field-label">Reason</span>
            <input className="input" value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} placeholder="Cycle count, damage, correction" required />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setMode(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy || !form.batch_id || !form.qty_change}>Save adjustment</button>
          </div>
        </form>
      </Modal>

      <Modal open={mode === 'writeoff'} title={MODES.writeoff.title} subtitle={MODES.writeoff.subtitle} onClose={() => setMode(null)}>
        <form onSubmit={submit}>
          {expired.length === 0 ? (
            <div className="empty-state">No expired batches on the shelf.</div>
          ) : (
            <div className="stack" style={{ gap: 8 }}>
              {expired.map((batch) => (
                <label key={batch.batch_id} className="row" style={{ gap: 10, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.batch_ids.includes(batch.batch_id)}
                    onChange={() => toggleBatch(batch.batch_id)}
                  />
                  <span>
                    <strong>{batch.medicine_name}</strong> · <span className="mono">{batch.batch_no}</span> ·{' '}
                    {Number(batch.qty_on_hand).toLocaleString('en-IN')} units · expired {new Date(batch.expiry_date).toLocaleDateString('en-IN')}
                  </span>
                </label>
              ))}
            </div>
          )}
          <div className="field" style={{ marginTop: 12 }}>
            <span className="field-label">Reason</span>
            <input className="input" value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} placeholder="Expired stock write-off" />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setMode(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy || form.batch_ids.length === 0}>
              Write off {form.batch_ids.length > 0 ? `${selectedQty.toLocaleString('en-IN')} units` : ''}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={mode === 'supplier'} title={MODES.supplier.title} subtitle={MODES.supplier.subtitle} onClose={() => setMode(null)}>
        <form onSubmit={submit}>
          <div className="field">
            <span className="field-label">Batch</span>
            <select className="select" value={form.batch_ids[0] || ''} onChange={(event) => setForm({ ...form, batch_ids: event.target.value ? [Number(event.target.value)] : [] })} required>
              <option value="">Choose…</option>
              {batchOptions.map((batch) => (
                <option key={batch.batch_id} value={batch.batch_id}>
                  {batch.medicine_name} · {batch.batch_no} · {batch.qty_on_hand} on hand
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <span className="field-label">Supplier</span>
            <input className="input" value={form.supplier} onChange={(event) => setForm({ ...form, supplier: event.target.value })} placeholder="Supplier name or code" required />
          </div>
          <div className="field">
            <span className="field-label">Reason</span>
            <input className="input" value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} placeholder="Short-dated, damaged in transit, recall" required />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setMode(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy || form.batch_ids.length === 0 || !form.supplier || !form.reason}>Return batch</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
