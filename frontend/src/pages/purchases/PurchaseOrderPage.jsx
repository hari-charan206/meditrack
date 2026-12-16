import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import PageHeader from '../../components/common/PageHeader.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Modal from '../../components/common/Modal.jsx';
import { purchasesApi, medicines as medicinesApi } from '../../api/index.js';
import { useToast } from '../../context/ToastContext.jsx';
import { usePermissions } from '../../context/PermissionContext.jsx';

const inr = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const STATUSES = ['', 'draft', 'pending_approval', 'approved', 'partially_received', 'received', 'cancelled'];

export default function PurchaseOrderPage() {
  const toast = useToast();
  const { can } = usePermissions();
  const { id } = useParams();
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [suppliers, setSuppliers] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ supplier_id: '', expected_at: '', notes: '', lines: [] });

  const load = useCallback(() => {
    setLoading(true);
    purchasesApi
      .purchaseOrders(status ? { status } : undefined)
      .then((res) => setOrders(res.data || []))
      .catch((error) => toast.error(error.message))
      .finally(() => setLoading(false));
  }, [status, toast]);

  useEffect(load, [load]);

  useEffect(() => {
    purchasesApi.suppliers().then((res) => setSuppliers(res.data || [])).catch(() => {});
    medicinesApi.list({ pageSize: 200 }).then((res) => setMedicines(res.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!id) {
      setDetail(null);
      return;
    }
    purchasesApi.purchaseOrder(id).then((res) => setDetail(res.data)).catch((error) => toast.error(error.message));
  }, [id, toast]);

  async function approveOrder(order) {
    try {
      await purchasesApi.approveOrder(order.po_id);
      toast.success(`${order.po_no} approved`);
      load();
    } catch (error) {
      toast.error(error.message);
    }
  }

  function openNew() {
    setForm({ supplier_id: '', expected_at: '', notes: '', lines: [{ medicine_id: '', qty_ordered: '', unit_cost: '' }] });
    setOpen(true);
  }

  function setLine(index, patch) {
    setForm((prev) => ({
      ...prev,
      lines: prev.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)),
    }));
  }

  const validLines = form.lines.filter((line) => line.medicine_id && Number(line.qty_ordered) > 0);
  const total = validLines.reduce((sum, line) => sum + Number(line.qty_ordered) * Number(line.unit_cost || 0), 0);

  async function createOrder(event) {
    event.preventDefault();
    if (!form.supplier_id || validLines.length === 0) {
      toast.error('Choose a supplier and at least one medicine');
      return;
    }
    setBusy(true);
    try {
      const result = await purchasesApi.createOrder({
        supplier_id: Number(form.supplier_id),
        expected_at: form.expected_at || null,
        notes: form.notes || null,
        items: validLines.map((line) => ({
          medicine_id: Number(line.medicine_id),
          qty_ordered: Number(line.qty_ordered),
          unit_cost: Number(line.unit_cost || 0),
        })),
      });
      const po = result.data || {};
      if (po.status === 'pending_approval') {
        toast.success(`Order worth ${inr(total)} needs approval — sent for review`);
      } else {
        toast.success(`Purchase order ${po.po_no || ''} created`);
      }
      setOpen(false);
      load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  const columns = [
    { key: 'po_no', label: 'PO', render: (row) => <Link className="mono" to={`/purchases/orders/${row.po_id}`}>{row.po_no}</Link> },
    { key: 'supplier_name', label: 'Supplier', render: (row) => row.supplier_name || `#${row.supplier_id}` },
    { key: 'created_at', label: 'Raised', render: (row) => new Date(row.created_at).toLocaleDateString('en-IN') },
    { key: 'expected_at', label: 'Expected', render: (row) => (row.expected_at ? new Date(row.expected_at).toLocaleDateString('en-IN') : '—') },
    { key: 'lines', label: 'Lines', align: 'right', render: (row) => row.lines ?? '—' },
    { key: 'total_value', label: 'Value', align: 'right', render: (row) => inr(row.total_value) },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge value={row.status} /> },
    {
      key: 'actions',
      label: '',
      align: 'right',
      render: (row) => (
        <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
          {can('purchase_orders', 'approve') && ['draft', 'pending_approval'].includes(row.status) && (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => approveOrder(row)}>Approve</button>
          )}
          {can('goods_receipt', 'create') && ['approved', 'partially_received'].includes(row.status) && (
            <Link className="btn btn-sm btn-ghost" to={`/purchases/receipts?po=${row.po_id}`}>Receive</Link>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Purchasing"
        title="Purchase orders"
        accent={detail ? detail.po_no : 'and deliveries'}
        subtitle="Raise, approve and track purchase orders against suppliers and suggested reorder quantities."
        actions={
          can('purchase_orders', 'create') && (
            <button type="button" className="btn btn-primary" onClick={openNew}>New order</button>
          )
        }
      />

      <div className="glass panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">{status ? `${orders.length} ${status.replaceAll('_', ' ')}` : 'All orders'}</div>
            <div className="panel-sub">{orders.length} purchase orders</div>
          </div>
          <label className="row">
            <span className="small muted">Status</span>
            <select className="input" value={status} onChange={(event) => setStatus(event.target.value)}>
              {STATUSES.map((value) => (
                <option key={value || 'all'} value={value}>{value ? value.replaceAll('_', ' ') : 'All'}</option>
              ))}
            </select>
          </label>
        </div>
        <DataTable columns={columns} rows={orders} loading={loading} rowKey="po_id" compact empty="No purchase orders yet." />
      </div>

      {detail && (
        <div className="glass panel mt-3">
          <div className="panel-head">
            <div>
              <div className="panel-title">{detail.po_no}</div>
              <div className="panel-sub">
                {detail.supplier_name || `Supplier #${detail.supplier_id}`} · {detail.status} · {inr(detail.total_value)}
              </div>
            </div>
            <div className="row" style={{ gap: 8 }}>
              {can('goods_receipt', 'create') && ['approved', 'partially_received'].includes(detail.status) && (
                <Link className="btn btn-sm btn-primary" to={`/purchases/receipts?po=${detail.po_id}`}>Receive goods</Link>
              )}
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => navigate('/purchases/orders')}>Close</button>
            </div>
          </div>
          <DataTable
            columns={[
              { key: 'medicine_name', label: 'Medicine', render: (row) => row.medicine_name || `#${row.medicine_id}` },
              { key: 'qty_ordered', label: 'Ordered', align: 'right' },
              { key: 'qty_received', label: 'Received', align: 'right' },
              { key: 'unit_cost', label: 'Unit cost', align: 'right', render: (row) => inr(row.unit_cost) },
            ]}
            rows={detail.items || []}
            rowKey="po_item_id"
            compact
            empty="No lines on this order."
          />
        </div>
      )}

      <Modal open={open} title="New purchase order" subtitle="One supplier per order; the total is checked against your approval limit." onClose={() => setOpen(false)} large>
        <form onSubmit={createOrder}>
          <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
            <label className="field" style={{ flex: '1 1 220px' }}>
              <span className="field-label">Supplier</span>
              <select className="select" value={form.supplier_id} onChange={(event) => setForm({ ...form, supplier_id: event.target.value })} required>
                <option value="">Choose…</option>
                {suppliers.map((supplier) => (
                  <option key={supplier.supplier_id} value={supplier.supplier_id}>{supplier.name}</option>
                ))}
              </select>
            </label>
            <label className="field" style={{ flex: '0 1 160px' }}>
              <span className="field-label">Expected</span>
              <input className="input" type="date" value={form.expected_at} onChange={(event) => setForm({ ...form, expected_at: event.target.value })} />
            </label>
          </div>

          <div className="field">
            <span className="field-label">Lines</span>
            <div className="stack" style={{ gap: 8 }}>
              {form.lines.map((line, index) => (
                <div key={index} className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <select
                    className="select"
                    style={{ flex: '2 1 220px' }}
                    value={line.medicine_id}
                    onChange={(event) => setLine(index, { medicine_id: event.target.value })}
                  >
                    <option value="">Medicine…</option>
                    {medicines.map((medicine) => (
                      <option key={medicine.medicine_id} value={medicine.medicine_id}>
                        {medicine.name} · {medicine.sku}
                      </option>
                    ))}
                  </select>
                  <input
                    className="input"
                    style={{ flex: '0 1 90px' }}
                    type="number"
                    min="1"
                    placeholder="Qty"
                    value={line.qty_ordered}
                    onChange={(event) => setLine(index, { qty_ordered: event.target.value })}
                  />
                  <input
                    className="input"
                    style={{ flex: '0 1 110px' }}
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Unit cost"
                    value={line.unit_cost}
                    onChange={(event) => setLine(index, { unit_cost: event.target.value })}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => setForm((prev) => ({ ...prev, lines: prev.lines.filter((_, i) => i !== index) }))}
                    disabled={form.lines.length === 1}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-sm btn-ghost mt-1"
              onClick={() => setForm((prev) => ({ ...prev, lines: [...prev.lines, { medicine_id: '', qty_ordered: '', unit_cost: '' }] }))}
            >
              Add line
            </button>
          </div>

          <div className="field">
            <span className="field-label">Notes</span>
            <textarea className="textarea" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </div>

          <div className="modal-actions">
            <span className="small muted" style={{ marginRight: 'auto' }}>{validLines.length} lines · {inr(total)}</span>
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy || validLines.length === 0 || !form.supplier_id}>Raise order</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
