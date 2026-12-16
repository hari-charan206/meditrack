import { useEffect, useState } from 'react';
import PageHeader from '../../components/common/PageHeader.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import SearchBar from '../../components/common/SearchBar.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import ExpiryBadge from '../../components/common/ExpiryBadge.jsx';
import Modal from '../../components/common/Modal.jsx';
import DateInput from '../../components/common/DateInput.jsx';
import { batches } from '../../api/inventoryApi.js';
import { medicines } from '../../api/medicineApi.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useToast } from '../../context/ToastContext.jsx';
import { usePermissions } from '../../context/PermissionContext.jsx';

const today = new Date().toISOString().slice(0, 10);

export default function BatchPage() {
  const toast = useToast();
  const { can } = usePermissions();
  const [term, setTerm] = useState('');
  const debounced = useDebounce(term);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [options, setOptions] = useState([]);
  const [busy, setBusy] = useState(false);

  function load() {
    setLoading(true);
    batches
      .list({ search: debounced, pageSize: 50 })
      .then((result) => setRows(result.data))
      .finally(() => setLoading(false));
  }

  useEffect(load, [debounced]);

  useEffect(() => {
    medicines.list({ pageSize: 200 }).then((result) => setOptions(result.data)).catch(() => {});
  }, []);

  const selectedMedicine = form
    ? options.find((item) => String(item.medicine_id) === String(form.medicine_id))
    : null;
  // MRP belongs to the medicine, not to a delivery: once the medicine has one,
  // every batch inherits it and only the quantity is entered.
  const inheritedMrp = Number(selectedMedicine?.mrp || 0);
  const unitMrp = inheritedMrp > 0 ? inheritedMrp : Number(form?.mrp || 0);
  const costValue = unitMrp * Number(form?.qty || 0);

  async function chooseMedicine(medicineId) {
    const chosen = options.find((item) => String(item.medicine_id) === medicineId);
    setForm((current) => ({
      ...current,
      medicine_id: medicineId,
      mrp: chosen && Number(chosen.mrp) > 0 ? String(chosen.mrp) : '',
      batch_no: '',
    }));
    if (!medicineId) return;
    try {
      const result = await batches.nextNo(medicineId);
      setForm((current) =>
        current && current.medicine_id === medicineId ? { ...current, batch_no: result.data?.batch_no || '' } : current,
      );
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (!Number(form.qty) || Number(form.qty) < 1) {
      toast.error('Quantity must be at least 1');
      return;
    }
    setBusy(true);
    try {
      await batches.create({
        ...form,
        qty: Number(form.qty),
        // cost_price is stored per unit; the ledger total is MRP × quantity.
        cost_price: unitMrp,
      });
      toast.success('Batch saved; stock posted through the ledger');
      setForm(null);
      load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  const columns = [
    { key: 'medicine_name', label: 'Medicine', render: (row) => <div><span className="cell-main">{row.medicine_name}</span><div className="small muted">{row.sku}</div></div> },
    { key: 'batch_no', label: 'Batch', render: (row) => <span className="mono">{row.batch_no}</span> },
    { key: 'expiry_date', label: 'Expiry', render: (row) => String(row.expiry_date).slice(0, 10) },
    {
      key: 'days_to_expiry',
      label: 'Age',
      render: (row) => (
        <ExpiryBadge
          bucket={row.days_to_expiry < 0 ? 'expired' : row.days_to_expiry <= 30 ? 'd30' : row.days_to_expiry <= 60 ? 'd60' : row.days_to_expiry <= 90 ? 'd90' : 'safe'}
          days={row.days_to_expiry}
        />
      ),
    },
    { key: 'qty_on_hand', label: 'Qty', align: 'right' },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge value={row.status} /> },
    {
      key: 'actions',
      label: '',
      align: 'right',
      render: (row) =>
        can('batches', 'edit') && row.status === 'active' ? (
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={async () => {
              const reason = window.prompt('Reason for quarantining this batch?');
              if (!reason) return;
              try {
                await batches.quarantine(row.batch_id, reason);
                toast.success('Batch quarantined');
                load();
              } catch (error) {
                toast.error(error.message);
              }
            }}
          >
            Quarantine
          </button>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Inventory"
        title="Batches and"
        accent="their dates"
        subtitle="A batch is the unit FEFO sells from. Quarantined stock is invisible to billing and to availability."
        actions={
          can('batches', 'create') && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setForm({ medicine_id: '', batch_no: '', mfg_date: today, expiry_date: '', qty: '', cost_price: '', mrp: '' })}
            >
              Add batch
            </button>
          )
        }
      />

      <div className="glass panel">
        <div className="panel-head">
          <div style={{ flex: 1, maxWidth: 420 }}>
            <SearchBar value={term} onChange={setTerm} placeholder="Search medicine or batch number…" />
          </div>
          <span className="badge badge-neutral">{rows.length} batches</span>
        </div>
        <DataTable columns={columns} rows={rows} loading={loading} rowKey="batch_id" empty="No batches match." />
      </div>

      <Modal open={Boolean(form)} title="New batch" subtitle="Stock enters through the ledger, so the history stays complete" onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={submit}>
            <div className="field">
              <span className="field-label">Medicine</span>
              <select
                className="select"
                value={form.medicine_id}
                onChange={(event) => chooseMedicine(event.target.value)}
                required
              >
                <option value="">Choose…</option>
                {options.map((item) => <option key={item.medicine_id} value={item.medicine_id}>{item.name} · {item.strength}</option>)}
              </select>
            </div>
            <div className="field-row">
              <div className="field">
                <span className="field-label">Batch number</span>
                <input className="input mono" value={form.batch_no} readOnly disabled placeholder={form.medicine_id ? 'Generating…' : 'Choose a medicine'} />
                <span className="small muted">Medicine initials + running number, e.g. Omez 20 → OM-01</span>
              </div>
              <div className="field">
                <span className="field-label">Quantity</span>
                <input
                  className="input"
                  type="number"
                  min="1"
                  step="1"
                  value={form.qty}
                  onChange={(event) => setForm({ ...form, qty: event.target.value })}
                  required
                />
                <span className="small muted">Must be at least 1</span>
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <span className="field-label">Manufactured</span>
                <DateInput value={form.mfg_date} onChange={(value) => setForm({ ...form, mfg_date: value })} max={today} required />
              </div>
              <div className="field">
                <span className="field-label">Expires</span>
                <DateInput value={form.expiry_date} onChange={(value) => setForm({ ...form, expiry_date: value })} min={today} required />
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <span className="field-label">Cost value</span>
                <input className="input" value={costValue > 0 ? `₹${costValue.toFixed(2)}` : '—'} readOnly disabled />
                <span className="small muted">MRP × quantity</span>
              </div>
              <div className="field">
                <span className="field-label">MRP per unit</span>
                {inheritedMrp > 0 ? (
                  <>
                    <input className="input" value={`₹${inheritedMrp.toFixed(2)}`} readOnly disabled />
                    <span className="small muted">Set on the medicine. Quantity never changes MRP.</span>
                  </>
                ) : (
                  <>
                    <input
                      className="input"
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.mrp}
                      onChange={(event) => setForm({ ...form, mrp: event.target.value })}
                      placeholder="Initial MRP"
                    />
                    <span className="small muted">First MRP for this medicine — later batches inherit it.</span>
                  </>
                )}
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save batch'}</button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
