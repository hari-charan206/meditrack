import { useEffect, useMemo, useState } from 'react';
import PageHeader from '../../components/common/PageHeader.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Modal from '../../components/common/Modal.jsx';
import { purchases } from '../../api/index.js';
import { useToast } from '../../context/ToastContext.jsx';
import { usePermissions } from '../../context/PermissionContext.jsx';

const inr = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

export default function ReorderSuggestionsPage() {
  const toast = useToast();
  const { can } = usePermissions();
  const [rows, setRows] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState([]);
  const [busy, setBusy] = useState(false);

  function load() {
    setLoading(true);
    purchases
      .reorderSuggestions()
      .then((res) => setRows(res.data || []))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    purchases.suppliers().then((res) => setSuppliers(res.data || [])).catch(() => {});
  }, []);

  function openOrder() {
    setLines(
      rows.map((row) => ({
        medicine_id: row.medicine_id,
        medicine_name: row.medicine_name,
        on_hand: Number(row.qty_on_hand),
        reorder_point: Number(row.reorder_point),
        qty_ordered: Math.max(1, Math.ceil(Number(row.suggested_qty) || 0)),
        unit_cost: Number(row.unit_cost || 0),
        supplier_id: row.supplier_id ? String(row.supplier_id) : '',
        include: true,
      })),
    );
    setOpen(true);
  }

  function setLine(index, patch) {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  const chosen = lines.filter((line) => line.include && Number(line.qty_ordered) > 0);
  const missingSupplier = chosen.filter((line) => !line.supplier_id);
  const estimate = chosen.reduce((sum, line) => sum + Number(line.qty_ordered) * Number(line.unit_cost || 0), 0);

  async function submit(event) {
    event.preventDefault();
    if (chosen.length === 0) {
      toast.error('Select at least one suggestion');
      return;
    }
    if (missingSupplier.length > 0) {
      toast.error(`Choose a supplier for ${missingSupplier[0].medicine_name}`);
      return;
    }
    setBusy(true);
    try {
      const bySupplier = chosen.reduce((acc, line) => {
        acc[line.supplier_id] = acc[line.supplier_id] || [];
        acc[line.supplier_id].push(line);
        return acc;
      }, {});
      const numbers = [];
      for (const [supplierId, supplierLines] of Object.entries(bySupplier)) {
        const result = await purchases.createOrder({
          supplier_id: Number(supplierId),
          items: supplierLines.map((line) => ({
            medicine_id: line.medicine_id,
            qty_ordered: Number(line.qty_ordered),
            unit_cost: Number(line.unit_cost || 0),
          })),
          notes: 'Raised from reorder suggestions',
        });
        const po = result.data || {};
        if (po.status === 'pending_approval') {
          toast.success(`Order sent for approval (#${po.approval_id})`);
        } else if (po.po_no) {
          numbers.push(po.po_no);
        }
      }
      if (numbers.length > 0) toast.success(`Created ${numbers.join(', ')}`);
      setOpen(false);
      load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  const columns = [
    { key: 'medicine_name', label: 'Medicine', render: (row) => <span className="cell-main">{row.medicine_name}</span> },
    { key: 'sku', label: 'SKU', render: (row) => <span className="mono">{row.sku}</span> },
    { key: 'qty_on_hand', label: 'On hand', align: 'right', render: (row) => Number(row.qty_on_hand).toLocaleString('en-IN') },
    { key: 'reorder_point', label: 'Reorder at', align: 'right', render: (row) => Number(row.reorder_point).toLocaleString('en-IN') },
    { key: 'suggested_qty', label: 'Suggested', align: 'right', render: (row) => <strong>{Number(row.suggested_qty).toLocaleString('en-IN')}</strong> },
    { key: 'shortfall_value', label: 'Est. value', align: 'right', render: (row) => inr(row.shortfall_value) },
    {
      key: 'days_to_expiry',
      label: 'Earliest expiry',
      align: 'right',
      render: (row) => (row.days_to_expiry == null ? '—' : `${Number(row.days_to_expiry)} d`),
    },
    { key: 'supplier_name', label: 'Best supplier', render: (row) => row.supplier_name || <span className="muted">Not quoted</span> },
    { key: 'unit_cost', label: 'Unit cost', align: 'right', render: (row) => (row.unit_cost == null ? '—' : inr(row.unit_cost)) },
  ];

  const summary = useMemo(
    () => ({
      items: rows.length,
      units: rows.reduce((sum, row) => sum + Number(row.suggested_qty || 0), 0),
      value: rows.reduce((sum, row) => sum + Number(row.shortfall_value || 0), 0),
    }),
    [rows],
  );

  return (
    <>
      <PageHeader
        eyebrow="Purchasing"
        title="Reorder suggestions"
        subtitle="Medicines at or below their reorder point, live stock only — expired batches never mask a shortage."
        actions={
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={load}>Refresh</button>
            {can('purchase_orders', 'create') && (
              <button type="button" className="btn btn-primary" onClick={openOrder} disabled={rows.length === 0}>
                Create purchase order
              </button>
            )}
          </div>
        }
      />

      <div className="glass panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">{summary.items} medicines to reorder</div>
            <div className="panel-sub">
              {summary.units.toLocaleString('en-IN')} units suggested · {inr(summary.value)} estimated
            </div>
          </div>
        </div>
        <DataTable columns={columns} rows={rows} loading={loading} rowKey="medicine_id" compact empty="Nothing needs reordering right now." />
      </div>

      <Modal
        open={open}
        title="Create purchase order"
        subtitle="Suggestions are grouped by supplier; one purchase order is raised per supplier."
        onClose={() => setOpen(false)}
        large
      >
        <form onSubmit={submit}>
          <div className="stack" style={{ gap: 10, maxHeight: '46vh', overflowY: 'auto' }}>
            {lines.map((line, index) => (
              <div key={line.medicine_id} className="glass-flat" style={{ padding: 10 }}>
                <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <label className="row small" style={{ gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={line.include}
                      onChange={(event) => setLine(index, { include: event.target.checked })}
                    />
                    <strong>{line.medicine_name}</strong>
                    <span className="muted">on hand {line.on_hand} / reorder {line.reorder_point}</span>
                  </label>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <label className="field" style={{ minWidth: 100 }}>
                      <span className="field-label">Qty</span>
                      <input
                        className="input"
                        type="number"
                        min="1"
                        value={line.qty_ordered}
                        onChange={(event) => setLine(index, { qty_ordered: event.target.value })}
                      />
                    </label>
                    <label className="field" style={{ minWidth: 110 }}>
                      <span className="field-label">Unit cost</span>
                      <input
                        className="input"
                        type="number"
                        step="0.01"
                        min="0"
                        value={line.unit_cost}
                        onChange={(event) => setLine(index, { unit_cost: event.target.value })}
                      />
                    </label>
                    <label className="field" style={{ minWidth: 170 }}>
                      <span className="field-label">Supplier</span>
                      <select
                        className="select"
                        value={line.supplier_id}
                        onChange={(event) => setLine(index, { supplier_id: event.target.value })}
                      >
                        <option value="">Choose…</option>
                        {suppliers.map((supplier) => (
                          <option key={supplier.supplier_id} value={supplier.supplier_id}>
                            {supplier.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="modal-actions">
            <span className="small muted" style={{ marginRight: 'auto' }}>
              {chosen.length} lines · {inr(estimate)} estimated
            </span>
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy || chosen.length === 0}>
              Create {chosen.length > 1 ? 'orders' : 'order'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
