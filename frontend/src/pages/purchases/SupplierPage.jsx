import { useCallback, useEffect, useState } from 'react';
import PageHeader from '../../components/common/PageHeader.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Modal from '../../components/common/Modal.jsx';
import { purchasesApi, medicines as medicinesApi } from '../../api/index.js';
import { useToast } from '../../context/ToastContext.jsx';
import { usePermissions } from '../../context/PermissionContext.jsx';

const inr = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const EMPTY = { code: '', name: '', contact_person: '', phone: '', email: '', address: '', gstin: '', lead_time_days: 7 };

export default function SupplierPage() {
  const toast = useToast();
  const { can } = usePermissions();
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [prices, setPrices] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [priceForm, setPriceForm] = useState({ medicine_id: '', price: '' });

  const load = useCallback(() => {
    setLoading(true);
    purchasesApi
      .suppliers(search ? { search } : undefined)
      .then((res) => setSuppliers(res.data || []))
      .catch((error) => toast.error(error.message))
      .finally(() => setLoading(false));
  }, [search, toast]);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    medicinesApi.list({ pageSize: 200 }).then((res) => setMedicines(res.data || [])).catch(() => {});
  }, []);

  async function openDetail(supplier) {
    setDetailLoading(true);
    setDetail({ ...supplier, prices: [], performance: null });
    try {
      const res = await purchasesApi.supplier(supplier.supplier_id);
      setDetail(res.data);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setDetailLoading(false);
    }
  }

  function openEdit(supplier) {
    setEditing(supplier);
    setForm({
      code: supplier.code || '',
      name: supplier.name || '',
      contact_person: supplier.contact_person || '',
      phone: supplier.phone || '',
      email: supplier.email || '',
      address: supplier.address || '',
      gstin: supplier.gstin || '',
      lead_time_days: supplier.lead_time_days ?? 7,
    });
  }

  function openCreate() {
    setEditing({});
    setForm(EMPTY);
  }

  async function saveSupplier(event) {
    event.preventDefault();
    setBusy(true);
    try {
      if (editing?.supplier_id) {
        await purchasesApi.updateSupplier(editing.supplier_id, {
          name: form.name,
          contact_person: form.contact_person || null,
          phone: form.phone || null,
          email: form.email || null,
          address: form.address || null,
          gstin: form.gstin || null,
          lead_time_days: form.lead_time_days === '' ? null : Number(form.lead_time_days),
        });
        toast.success(`${form.name} updated`);
      } else {
        await purchasesApi.createSupplier({
          ...form,
          lead_time_days: Number(form.lead_time_days) || 7,
        });
        toast.success(`${form.name} added`);
      }
      setEditing(null);
      load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(supplier) {
    try {
      await purchasesApi.updateSupplier(supplier.supplier_id, { is_active: !supplier.is_active });
      toast.success(`${supplier.name} ${supplier.is_active ? 'deactivated' : 'reactivated'}`);
      setDetail(null);
      load();
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function savePrice(event) {
    event.preventDefault();
    if (!detail?.supplier_id) return;
    setBusy(true);
    try {
      await purchasesApi.setSupplierPrice(detail.supplier_id, {
        medicine_id: Number(priceForm.medicine_id),
        price: Number(priceForm.price),
      });
      toast.success('Price updated');
      setPriceForm({ medicine_id: '', price: '' });
      const res = await purchasesApi.supplier(detail.supplier_id);
      setDetail(res.data);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  const columns = [
    {
      key: 'name',
      label: 'Supplier',
      render: (row) => (
        <div>
          <strong>{row.name}</strong>
          <div className="small muted mono">{row.code}</div>
        </div>
      ),
    },
    { key: 'contact_person', label: 'Contact', render: (row) => row.contact_person || '—' },
    {
      key: 'phone',
      label: 'Phone / email',
      render: (row) => (
        <div className="small">
          <div>{row.phone || '—'}</div>
          <div className="muted">{row.email || '—'}</div>
        </div>
      ),
    },
    { key: 'lead_time_days', label: 'Lead (d)', align: 'right', render: (row) => row.lead_time_days ?? '—' },
    { key: 'orders', label: 'POs', align: 'right', render: (row) => Number(row.orders || 0) },
    { key: 'received_value', label: 'Received value', align: 'right', render: (row) => inr(row.received_value) },
    {
      key: 'is_active',
      label: 'Status',
      render: (row) => <StatusBadge value={row.is_active ? 'active' : 'inactive'} />,
    },
    {
      key: 'actions',
      label: '',
      align: 'right',
      render: (row) => (
        <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => openDetail(row)}>Details</button>
          {can('suppliers', 'edit') && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => openEdit(row)}>Edit</button>
          )}
        </div>
      ),
    },
  ];

  const performance = detail?.performance || null;

  return (
    <>
      <PageHeader
        eyebrow="Purchasing"
        title="Suppliers"
        subtitle="Who you buy from, what they quote and how reliably they deliver."
        actions={
          can('suppliers', 'create') && (
            <button type="button" className="btn btn-primary" onClick={openCreate}>New supplier</button>
          )
        }
      />

      <div className="glass panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">{suppliers.length} suppliers</div>
            <div className="panel-sub">Search by name or code</div>
          </div>
          <input
            className="input"
            style={{ maxWidth: 260 }}
            placeholder="Search suppliers…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <DataTable columns={columns} rows={suppliers} loading={loading} rowKey="supplier_id" compact empty="No suppliers yet." />
      </div>

      <Modal open={Boolean(detail)} title={detail?.name || 'Supplier'} subtitle={detail?.code} onClose={() => setDetail(null)} large>
        {detailLoading ? (
          <div className="empty-state">Loading supplier…</div>
        ) : (
          <div className="stack" style={{ gap: 14 }}>
            <div className="small muted">
              {[detail?.contact_person, detail?.phone, detail?.email, detail?.gstin].filter(Boolean).join(' · ') || 'No contact details on file'}
            </div>
            <div className="small">
              Lead time {detail?.lead_time_days ?? '—'} days · {detail?.orders ?? 0} purchase orders · {inr(detail?.received_value)} received
            </div>

            {performance && (
              <div className="glass-flat" style={{ padding: 10 }}>
                <div className="panel-title small">Delivery performance</div>
                <div className="row" style={{ gap: 18, flexWrap: 'wrap', marginTop: 6 }}>
                  {Object.entries(performance)
                    .filter(([key]) => !['supplier_id', 'supplier_name'].includes(key))
                    .slice(0, 6)
                    .map(([key, value]) => (
                      <div key={key}>
                        <div className="small muted">{key.replaceAll('_', ' ')}</div>
                        <strong>{value == null ? '—' : String(value)}</strong>
                      </div>
                    ))}
                </div>
              </div>
            )}

            <div>
              <div className="panel-title small">Quoted prices</div>
              <DataTable
                columns={[
                  { key: 'medicine_name', label: 'Medicine', render: (row) => row.medicine_name },
                  { key: 'sku', label: 'SKU', render: (row) => <span className="mono">{row.sku}</span> },
                  { key: 'price', label: 'Price', align: 'right', render: (row) => inr(row.price) },
                  {
                    key: 'valid_from',
                    label: 'Valid from',
                    render: (row) => (row.valid_from ? new Date(row.valid_from).toLocaleDateString('en-IN') : '—'),
                  },
                  {
                    key: 'valid_to',
                    label: 'Until',
                    render: (row) => (row.valid_to ? new Date(row.valid_to).toLocaleDateString('en-IN') : <span className="badge badge-ok">current</span>),
                  },
                ]}
                rows={detail?.prices || []}
                rowKey="price_id"
                compact
                empty="No prices quoted yet."
              />
            </div>

            {can('suppliers', 'edit') && (
              <form onSubmit={savePrice} className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <label className="field" style={{ flex: '2 1 200px' }}>
                  <span className="field-label">Quote a price</span>
                  <select
                    className="select"
                    value={priceForm.medicine_id}
                    onChange={(event) => setPriceForm({ ...priceForm, medicine_id: event.target.value })}
                    required
                  >
                    <option value="">Medicine…</option>
                    {medicines.map((medicine) => (
                      <option key={medicine.medicine_id} value={medicine.medicine_id}>{medicine.name} · {medicine.sku}</option>
                    ))}
                  </select>
                </label>
                <label className="field" style={{ flex: '0 1 120px' }}>
                  <span className="field-label">Price</span>
                  <input
                    className="input"
                    type="number"
                    step="0.01"
                    min="0"
                    value={priceForm.price}
                    onChange={(event) => setPriceForm({ ...priceForm, price: event.target.value })}
                    required
                  />
                </label>
                <button type="submit" className="btn btn-primary" disabled={busy || !priceForm.medicine_id || priceForm.price === ''}>
                  Save price
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => toggleActive(detail)}>
                  {detail?.is_active ? 'Deactivate' : 'Reactivate'}
                </button>
              </form>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(editing)}
        title={editing?.supplier_id ? 'Edit supplier' : 'New supplier'}
        subtitle="Contact details and lead time drive reorder suggestions and receiving."
        onClose={() => setEditing(null)}
      >
        <form onSubmit={saveSupplier}>
          <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
            {!editing?.supplier_id && (
              <label className="field" style={{ flex: '0 1 140px' }}>
                <span className="field-label">Code</span>
                <input className="input" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} placeholder="SUP-001" required />
              </label>
            )}
            <label className="field" style={{ flex: '1 1 220px' }}>
              <span className="field-label">Name</span>
              <input className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
            </label>
          </div>
          <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
            <label className="field" style={{ flex: '1 1 180px' }}>
              <span className="field-label">Contact person</span>
              <input className="input" value={form.contact_person} onChange={(event) => setForm({ ...form, contact_person: event.target.value })} />
            </label>
            <label className="field" style={{ flex: '1 1 160px' }}>
              <span className="field-label">Phone</span>
              <input className="input" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
            </label>
          </div>
          <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
            <label className="field" style={{ flex: '1 1 200px' }}>
              <span className="field-label">Email</span>
              <input className="input" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
            </label>
            <label className="field" style={{ flex: '0 1 140px' }}>
              <span className="field-label">GSTIN</span>
              <input className="input" value={form.gstin} onChange={(event) => setForm({ ...form, gstin: event.target.value })} />
            </label>
            <label className="field" style={{ flex: '0 1 120px' }}>
              <span className="field-label">Lead days</span>
              <input className="input" type="number" min="0" value={form.lead_time_days} onChange={(event) => setForm({ ...form, lead_time_days: event.target.value })} />
            </label>
          </div>
          <div className="field">
            <span className="field-label">Address</span>
            <textarea className="textarea" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy || !form.name || (!editing?.supplier_id && !form.code)}>
              {editing?.supplier_id ? 'Save changes' : 'Add supplier'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
