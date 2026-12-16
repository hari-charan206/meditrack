import { useEffect, useState } from 'react';
import PageHeader from '../../components/common/PageHeader.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import ExpiryBadge from '../../components/common/ExpiryBadge.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import { sales } from '../../api/salesApi.js';
import { medicines } from '../../api/medicineApi.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { usePermissions } from '../../context/PermissionContext.jsx';
import { useDebounce } from '../../hooks/useDebounce.js';

const inr = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const today = new Date().toISOString().slice(0, 10);

export default function BillingPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { can } = usePermissions();
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search);
  const [medicineOptions, setMedicineOptions] = useState([]);
  const [prescription, setPrescription] = useState(null);
  const [cart, setCart] = useState([]);
  const [form, setForm] = useState({
    medicine_id: '',
    qty: '1',
    customer_id: '',
    payment_method: 'cash',
    tendered: '',
    discount: 0,
    discountReason: '',
    prescription_id: '',
    dispense_method: 'counter',
    tablet_count_override: '',
    print_receipt: true,
  });
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [invoice, setInvoice] = useState(null);

  useEffect(() => {
    sales.customers().then((result) => setCustomers(result.data)).catch(() => {});
    medicines.list({ pageSize: 300 }).then((result) => setMedicineOptions(result.data)).catch(() => {});
  }, []);

  function selectedMedicine(id) {
    return medicineOptions.find((item) => String(item.medicine_id) === String(id));
  }

  const term = search.trim().toLowerCase();
  const matchingMedicines = term
    ? medicineOptions.filter((item) =>
        `${item.name} ${item.sku || ''} ${item.strength || ''}`.toLowerCase().includes(term),
      )
    : medicineOptions;

  function addItem(event) {
    event.preventDefault();
    const medicine = selectedMedicine(form.medicine_id);
    if (!medicine) { toast.error('Choose a medicine first'); return; }
    const qty = parseInt(form.qty, 10);
    if (!qty || qty < 1) { toast.error('Enter a valid quantity'); return; }
    if (form.discount) {
      toast.success('Cart discounts are applied at the top of the bill, not per line');
    }
    const existing = cart.find((item) => String(item.medicine_id) === String(medicine.medicine_id));
    if (existing) {
      setCart(cart.map((item) => (item.medicine_id === medicine.medicine_id ? { ...item, qty: item.qty + qty } : item)));
    } else {
      setCart([
        ...cart,
        {
          medicine_id: medicine.medicine_id,
          name: medicine.name,
          strength: medicine.strength,
          dosage_form: medicine.dosage_form,
          mrp: Number(medicine.mrp) || 0,
          qty,
          approved: null,
        },
      ]);
    }
    setForm((f) => ({ ...f, medicine_id: '', qty: '1' }));
  }

  function remove(medicine_id) {
    setCart(cart.filter((item) => String(item.medicine_id) !== String(medicine_id)));
  }

  function updateCartQty(medicine_id, qty) {
    if (qty < 1) return setCart(cart.filter((item) => String(item.medicine_id) !== String(medicine_id)));
    setCart(cart.map((item) => (item.medicine_id === medicine_id ? { ...item, qty } : item)));
  }

  function updateCartApproved(medicine_id, approved) {
    setCart(cart.map((item) => (item.medicine_id === medicine_id ? { ...item, approved } : item)));
  }

  const subtotal = cart.reduce((sum, item) => sum + Number(item.mrp) * item.qty, 0);
  const discountAmount = (subtotal * form.discount) / 100;
  const payable = Math.max(0, subtotal - discountAmount);

  /** Checks live branch stock per line; the server re-checks and allocates FEFO at save time. */
  async function checkStock() {
    if (cart.length === 0) {
      setPreview(null);
      return { warnings: [] };
    }
    setBusy(true);
    setPreviewError(null);
    try {
      const checked = await Promise.all(
        cart.map(async (item) => {
          const result = await sales.availability({ medicineId: item.medicine_id, qty: item.qty });
          return { item, available: Number(result.data?.available || 0) };
        }),
      );
      const warnings = checked
        .filter((row) => row.available < row.item.qty)
        .map((row) => `${row.item.name}: need ${row.item.qty}, only ${row.available} sellable in this branch`);
      const summary = { warnings, total: payable, lines: cart.length };
      setPreview(summary);
      return summary;
    } catch (error) {
      setPreviewError(error.message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  /** Recheck the cart against live stock, then ask for confirmation. */
  async function reviewAndBill() {
    if (cart.length === 0) {
      toast.error('Add at least one medicine first');
      return;
    }
    const summary = await checkStock();
    if (!summary) return;
    if (summary.warnings.length > 0) {
      toast.error('Not enough sellable stock for this bill');
      return;
    }
    setSubmitOpen(true);
  }

  useEffect(() => {
    checkStock();
  }, [user?.user_id]);

  const canApprove = can('sales', 'approve') && cart.some((item) => item.approved === 'pending');

  async function submit() {
    setBusy(true);
    setSubmitOpen(false);
    try {
      const result = await sales.create({
        customer_id: form.customer_id ? Number(form.customer_id) : null,
        payment_mode: form.payment_method,
        prescription_id: form.prescription_id ? Number(form.prescription_id) : null,
        notes: form.discountReason || null,
        items: cart.map((item) => ({
          medicine_id: item.medicine_id,
          qty: item.qty,
          discount_pct: Number(form.discount) || 0,
        })),
      });
      const data = result.data || {};
      toast.success(
        data.status === 'completed'
          ? `Invoice ${data.invoice_no} saved · ${inr(data.total || 0)}`
          : data.status === 'pending_approval'
            ? 'Bill sent for approval — a manager has to approve the discount first'
            : 'Sale created',
      );
      if (data.sale_id) {
        setCart([]);
        setForm({ ...form, discount: 0, discountReason: '', prescription_id: '' });
        setPreview(null);
        setInvoice(data);
      }
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  const cartColumns = [
    {
      key: 'name',
      label: 'Medicine',
      render: (item) => (
        <div>
          <span className="cell-main">{item.name}</span>
          <span className="small muted">{item.strength} · {item.dosage_form}</span>
        </div>
      ),
    },
    { key: 'mrp', label: 'MRP', align: 'right', render: (item) => inr(item.mrp) },
    {
      key: 'qty',
      label: 'Qty',
      align: 'right',
      render: (item) => (
        <input className="input input-sm" type="number" min="1" value={item.qty} onChange={(event) => updateCartQty(item.medicine_id, parseInt(event.target.value, 10) || 1)} />
      ),
    },
    {
      key: 'aml',
      label: 'Amlodipine',
      render: (item) =>
        (() => {
          const medicine = selectedMedicine(item.medicine_id);
          return medicine && medicine.strength?.toLowerCase().includes('amlodine') ? (
            <span style={{ color: 'var(--danger)' }}>Mandatory override</span>
          ) : null;
        })(),
    },
    {
      key: 'approve',
      label: 'Status',
      render: (item) => (
        canApprove ? (
          <span className="badge badge-info">{item.approved === 'pending' ? 'awaiting approval' : 'approved'}</span>
        ) : item.approved === 'approved' ? <span className="badge badge-ok">approved</span> : <span className="badge badge-neutral">—</span>
      ),
    },
    {
      key: 'remove',
      label: '',
      render: (item) => (
        <button type="button" className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => remove(item.medicine_id)}>
          ✕
        </button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Billing"
        title="Sell the earliest"
        accent="batch first"
        subtitle="The bill is allocated FEFO at save time. Expired batches are blocked; stock below zero is blocked. A safety check runs first."
        actions={
          <>
            {(preview?.warnings?.length || 0) > 0 && <div className="badge badge-danger" style={{ marginRight: 8 }}>{preview.warnings.length} warning{preview.warnings.length > 1 ? 's' : ''}</div>}
            {can('sales', 'create') && <button type="button" className="btn btn-primary" onClick={reviewAndBill} disabled={busy}>{busy ? 'Checking…' : 'Recheck & bill'}</button>}
          </>
        }
      />

      <div className="grid grid-main">
        {/* left: medicine selector + eatables */}
        <div className="glass panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Add medicine</div>
              <div className="panel-sub">Selected by resident pharmacist · scans scan for expiry</div>
            </div>
          </div>
          <form onSubmit={addItem}>
            <div className="field">
              <span className="field-label">Scan or search</span>
              <input className="input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="amlodipine 5 mg" />
            </div>

            <div className="field">
              <span className="field-label">Medicine</span>
              <select
                className="select"
                value={form.medicine_id}
                onChange={(event) => setForm({ ...form, medicine_id: event.target.value })}
                required
              >
                <option value="">{matchingMedicines.length ? 'Choose a medicine…' : 'No medicine matches the search'}</option>
                {matchingMedicines.map((item) => (
                  <option key={item.medicine_id} value={item.medicine_id}>
                    {item.name}{item.strength ? ` · ${item.strength}` : ''} — ₹{Number(item.mrp || 0).toFixed(2)}
                    {item.available !== undefined ? ` · ${item.available} in stock` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
              <div className="field" style={{ maxWidth: 120, marginBottom: 0 }}>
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
              </div>
              <button type="submit" className="btn btn-primary" disabled={busy}>Add to cart</button>
            </div>

            {cart.length === 0 && (
              <div className="mt-2">
                <DataTable compact rowKey="medicine_id" loading={busy} empty={search ? 'No medicine matches that search.' : 'Type a name to begin.'} columns={[{ key: 'name', label: 'Medicine', render: (row) => <span className="cell-main">{row.name}</span> }, { key: 'mrp', label: 'MRP', render: (row) => '₹' + (Number(row.mrp) || 0) }]} rows={medicineOptions.slice(0, 12)} />
              </div>
            )}
          </form>

          <hr className="divider" />
          <div className="small muted">Warnings show here the moment FEFO picks the earliest batch.</div>
        </div>

        {/* right: cart + preview + pay */}
        <div className="glass panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Cart</div>
              <div className="panel-sub">{cart.length} line{cart.length === 1 ? '' : 's'}</div>
            </div>
          </div>

          {cart.length === 0 ? (
            <div className="empty-state">The cart is empty. Add medicines to begin a bill.</div>
          ) : (
            <div style={{ maxHeight: 280, overflow: 'auto' }}>
              <DataTable columns={cartColumns} rows={cart} rowKey="medicine_id" compact />
            </div>
          )}

          {previewError && (
            <div className="badge badge-danger" style={{ display: 'block', marginTop: 6 }}>⚠️ {previewError}</div>
          )}

          {preview?.warnings && preview.warnings.length > 0 && (
            <div className="stack mt-1" style={{ gap: 6 }}>
              {preview.warnings.map((warning, index) => (
                <div key={index} className="badge badge-danger" style={{ display: 'block' }}>
                  ⚠️ {warning}
                </div>
              ))}
            </div>
          )}

          {can('sales', 'approve') && cart.some((item) => item.approved === 'pending') && (
            <div className="row between" style={{ marginTop: 6 }}>
              <button type="button" className="btn btn-sm btn-primary" onClick={submit}>Approve and bill</button>
              <button type="button" className="btn btn-sm btn-ghost">Leave pending</button>
            </div>
          )}
        </div>

        <div className="glass panel mt-3">
          <div className="panel-head"><div className="panel-title">Payment &amp; breakdown</div></div>

          <div className="row stop-stack-it" style={{ maxWidth: 260 }}>
            <div className="cell-stat">Subtotal<span className="mono">{inr(subtotal)}</span></div>
            <div className="cell-stat">Discount<span className="mono" style={{ color: 'var(--danger)' }}>-{inr(discountAmount)}</span></div>
            <div className="cell-stat">Returnable after discount<span style={{ color: 'var(--danger)' }}>{inr(payable)}</span>
              <span className="mono muted">{discountAmount ? `(screen rate ${form.discount}%)` : ''}</span>
            </div>
          </div>

          <form className="mt-2" onSubmit={(event) => event.preventDefault()}>
            <div className="field">
              <span className="field-label">Customer</span>
              <select className="select" value={form.customer_id} onChange={(event) => setForm({ ...form, customer_id: event.target.value })}>
                <option value="">Walk-in</option>
                {customers.map((row) => (
                  <option key={row.customer_id} value={row.customer_id}>{row.full_name || row.name}</option>
                ))}
              </select>
            </div>

            <div className="field">
              <span className="field-label">Prescription</span>
              <input className="input" value={form.prescription_id} onChange={(event) => setForm({ ...form, prescription_id: event.target.value })} placeholder="Optional: prescription number or barcode" />
            </div>

            <div className="field">
              <span className="field-label">Discount (avoid wrong per-unit markdown)</span>
              <input className="input" type="number" min="0" max="70" value={form.discount} onChange={(event) => setForm({ ...form, discount: event.target.value })} placeholder="percent" />
              <div style={{ fontSize: '0.75rem', color: 'var(--dim)' }}>Enter discount reason to explain it.</div>
            </div>

            <div className="field">
              <span className="field-label">Reason for discount</span>
              <input className="input" value={form.discountReason} onChange={(event) => setForm({ ...form, discountReason: event.target.value })} placeholder="loyalty, exchange, expiry markdown" />
            </div>
          </form>
        </div>
      </div>

      {invoice && (
        <div className="glass panel mt-3">
          <div className="panel-head">
            <div>
              <div className="panel-title">Invoice {invoice.invoice_no}</div>
              <div className="panel-sub">
                {new Date(invoice.sale_date).toLocaleDateString('en-IN')} · {invoice.payment_mode} · {invoice.payment_status}
              </div>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => window.print()}>
                Print
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setInvoice(null)}>
                New bill
              </button>
            </div>
          </div>

          <DataTable
            compact
            rowKey="batch_id"
            rows={invoice.items || []}
            empty="No lines saved."
            columns={[
              { key: 'medicine_name', label: 'Medicine' },
              { key: 'batch_no', label: 'Batch', render: (row) => <span className="mono">{row.batch_no}</span> },
              { key: 'expiry_date', label: 'Expiry', render: (row) => String(row.expiry_date).slice(0, 10) },
              { key: 'qty', label: 'Qty', align: 'right' },
              { key: 'unit_price', label: 'MRP', align: 'right', render: (row) => inr(row.unit_price) },
              { key: 'line_total', label: 'Line total', align: 'right', render: (row) => inr(row.line_total) },
            ]}
          />

          <div className="row between mt-2">
            <span className="muted">FEFO: earliest-expiring batch was dispensed first</span>
            <strong>{inr(invoice.total)}</strong>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={submitOpen}
        title="Confirm the bill"
        message="FEFO picks the earliest-expiring batch for every line. Expired batches cannot be sold; stock below zero cannot be sold. This sale will be sent for approval if the total exceeds your limit."
        onClose={() => setSubmitOpen(false)}
        onConfirm={() => submit()}
      />
    </>
  );
}
