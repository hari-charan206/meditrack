import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import PageHeader from '../../components/common/PageHeader.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import { medicines } from '../../api/medicineApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { usePermissions } from '../../context/PermissionContext.jsx';

const BLANK = {
  sku: '',
  barcode: '',
  name: '',
  generic_id: '',
  category_id: '',
  manufacturer_id: '',
  strength: '',
  dosage_form: 'Tablet',
  schedule: 'none',
  base_unit_id: '',
  units_per_pack: 1,
  reorder_point: 0,
  reorder_qty: 0,
  gst_rate: 12,
  mrp: '',
  storage_notes: '',
};

export default function MedicineFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const { can } = usePermissions();
  const [form, setForm] = useState(BLANK);
  const [meta, setMeta] = useState({ generics: [], categories: [], manufacturers: [], units: [] });
  const [batchOptions, setBatchOptions] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    medicines.meta().then((result) => setMeta(result.data)).catch(() => {});
    if (editing) {
      medicines.get(id).then((result) => {
        setForm({ ...BLANK, ...result.data });
        // This medicine's own batches, not the whole catalogue.
        setBatchOptions(result.data.batches || []);
      });
    } else {
      setBatchOptions([]);
    }
  }, [id, editing]);

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      if (editing) {
        await medicines.update(id, form);
        toast.success('Medicine updated');
      } else {
        await medicines.create(form);
        toast.success('Medicine added to the catalogue');
        navigate('/medicines');
      }
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  const batchColumns = [
    { key: 'batch_no', label: 'Batch', render: (row) => <span className="mono">{row.batch_no}</span> },
    { key: 'expiry_date', label: 'Expiry', render: (row) => String(row.expiry_date).slice(0, 10) },
    {
      key: 'days_to_expiry',
      label: 'Status',
      render: (row) => <StatusBadge value={row.days_to_expiry < 0 ? 'expired' : row.days_to_expiry <= 30 ? 'd30' : row.days_to_expiry <= 60 ? 'd60' : row.days_to_expiry <= 90 ? 'd90' : 'safe'} />,
    },
    { key: 'qty_on_hand', label: 'Qty', align: 'right' },
    { key: 'mrp', label: 'MRP', align: 'right', render: (row) => `₹${Number(row.mrp || 0).toFixed(2)}` },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Catalogue"
        title={editing ? 'Edit' : 'New'}
        accent="medicine"
        subtitle="Reorder point and pack size drive the suggestions the buying screen makes."
        actions={<button type="button" className="btn btn-ghost" onClick={() => navigate('/medicines')}>Back</button>}
      />

      <div className="grid grid-main">
        <form className="glass panel" onSubmit={submit}>
          <div className="panel-head"><div className="panel-title">Catalogue details</div></div>

          <div className="field-row">
            <div className="field">
              <span className="field-label">SKU *</span>
              <input className="input" value={form.sku} onChange={(event) => update('sku', event.target.value)} required disabled={editing} />
            </div>
            <div className="field">
              <span className="field-label">Barcode</span>
              <input className="input" value={form.barcode || ''} onChange={(event) => update('barcode', event.target.value)} />
            </div>
          </div>

          <div className="field">
            <span className="field-label">Brand name *</span>
            <input className="input" value={form.name} onChange={(event) => update('name', event.target.value)} required />
          </div>

          <div className="field-row">
            <div className="field">
              <span className="field-label">Molecule</span>
              <select className="select" value={form.generic_id || ''} onChange={(event) => update('generic_id', event.target.value)}>
                <option value="">—</option>
                {meta.generics.map((item) => <option key={item.generic_id} value={item.generic_id}>{item.name}</option>)}
              </select>
            </div>
            <div className="field">
              <span className="field-label">Category</span>
              <select className="select" value={form.category_id || ''} onChange={(event) => update('category_id', event.target.value)}>
                <option value="">—</option>
                {meta.categories.map((item) => <option key={item.category_id} value={item.category_id}>{item.name}</option>)}
              </select>
            </div>
            <div className="field">
              <span className="field-label">Manufacturer</span>
              <select className="select" value={form.manufacturer_id || ''} onChange={(event) => update('manufacturer_id', event.target.value)}>
                <option value="">—</option>
                {meta.manufacturers.map((item) => <option key={item.manufacturer_id} value={item.manufacturer_id}>{item.name}</option>)}
              </select>
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <span className="field-label">Strength</span>
              <input className="input" value={form.strength || ''} onChange={(event) => update('strength', event.target.value)} placeholder="650 mg" />
            </div>
            <div className="field">
              <span className="field-label">Dosage form</span>
              <input className="input" value={form.dosage_form || ''} onChange={(event) => update('dosage_form', event.target.value)} />
            </div>
            <div className="field">
              <span className="field-label">Schedule</span>
              <select className="select" value={form.schedule} onChange={(event) => update('schedule', event.target.value)}>
                <option value="none">OTC / none</option>
                <option value="H">H</option>
                <option value="H1">H1</option>
                <option value="X">X (restricted)</option>
              </select>
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <span className="field-label">Base unit</span>
              <select className="select" value={form.base_unit_id || ''} onChange={(event) => update('base_unit_id', event.target.value)}>
                <option value="">—</option>
                {meta.units.map((item) => <option key={item.unit_id} value={item.unit_id}>{item.name}</option>)}
              </select>
            </div>
            <div className="field">
              <span className="field-label">Units per pack</span>
              <input className="input" type="number" min="1" value={form.units_per_pack} onChange={(event) => update('units_per_pack', event.target.value)} />
            </div>
            <div className="field">
              <span className="field-label">GST %</span>
              <input className="input" type="number" min="0" max="28" value={form.gst_rate} onChange={(event) => update('gst_rate', event.target.value)} />
            </div>
            <div className="field">
              <span className="field-label">MRP per unit</span>
              <input className="input" type="number" min="0" step="0.01" value={form.mrp ?? ''} onChange={(event) => update('mrp', event.target.value)} placeholder="12.50" />
            </div>
          </div>

          <div className="small muted" style={{ marginTop: -6, marginBottom: 10 }}>
            MRP is the printed label price for one unit. Every batch of this medicine inherits it; quantities and supplier invoices do not change it.
          </div>

          <div className="field-row">
            <div className="field">
              <span className="field-label">Reorder point</span>
              <input className="input" type="number" min="0" value={form.reorder_point} onChange={(event) => update('reorder_point', event.target.value)} />
            </div>
            <div className="field">
              <span className="field-label">Reorder quantity</span>
              <input className="input" type="number" min="0" value={form.reorder_qty} onChange={(event) => update('reorder_qty', event.target.value)} />
            </div>
          </div>

          <div className="field">
            <span className="field-label">Storage notes</span>
            <textarea className="textarea" value={form.storage_notes || ''} onChange={(event) => update('storage_notes', event.target.value)} />
          </div>

          <button type="submit" className="btn btn-primary" disabled={busy || (!editing && !can('medicines', 'create'))}>
            {busy ? 'Saving…' : editing ? 'Save changes' : 'Add to catalogue'}
          </button>
        </form>

        <div className="glass panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Related batches</div>
              <div className="panel-sub">Oldest expiry first</div>
            </div>
          </div>
          <DataTable columns={batchColumns} rows={batchOptions} rowKey="batch_id" compact empty={editing ? 'No stock yet.' : 'Save the medicine to add stock.'} />
        </div>
      </div>
    </>
  );
}
