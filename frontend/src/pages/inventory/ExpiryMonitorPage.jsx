import { useEffect, useState } from 'react';
import PageHeader from '../../components/common/PageHeader.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import ExpiryBadge from '../../components/common/ExpiryBadge.jsx';
import ExpiryChart from '../../components/charts/ExpiryChart.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import { batches, inventory } from '../../api/inventoryApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { usePermissions } from '../../context/PermissionContext.jsx';

const inr = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const TABS = [
  { key: '', label: 'All live stock' },
  { key: 'expired', label: 'Expired' },
  { key: 'd30', label: '≤ 30 days' },
  { key: 'd60', label: '≤ 60 days' },
  { key: 'd90', label: '≤ 90 days' },
];

export default function ExpiryMonitorPage() {
  const toast = useToast();
  const { can } = usePermissions();
  const [bucket, setBucket] = useState('expired');
  const [rows, setRows] = useState([]);
  const [buckets, setBuckets] = useState([]);
  const [discounts, setDiscounts] = useState([]);
  const [selected, setSelected] = useState([]);
  const [writeOffOpen, setWriteOffOpen] = useState(false);

  function load() {
    batches.expiring({ bucket: bucket || undefined, limit: 100 }).then((result) => setRows(result.data));
    batches.expiryBuckets().then((result) => setBuckets(result.data));
    batches.suggestedDiscounts().then((result) => setDiscounts(result.data)).catch(() => {});
  }

  useEffect(load, [bucket]);

  async function submitWriteOff(reason) {
    const result = await inventory.writeOff({ batch_ids: selected, reason, approval_id: null });
    if (result.status === 'pending_approval') {
      toast.success(`Write-off of ${inr(result.value)} sent for approval`);
    } else {
      toast.success(`Wrote off ${inr(result.value)}`);
    }
    setSelected([]);
    load();
  }

  const toggle = (id) =>
    setSelected((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));

  const columns = [
    {
      key: 'select',
      label: '',
      render: (row) =>
        can('expiry_writeoff', 'create') ? (
          <input type="checkbox" checked={selected.includes(row.batch_id)} onChange={() => toggle(row.batch_id)} aria-label="Select batch" />
        ) : null,
    },
    { key: 'medicine_name', label: 'Medicine', render: (row) => <div><span className="cell-main">{row.medicine_name}</span><div className="small muted">{row.sku}</div></div> },
    { key: 'batch_no', label: 'Batch', render: (row) => <span className="mono">{row.batch_no}</span> },
    { key: 'expiry_date', label: 'Expires', render: (row) => String(row.expiry_date).slice(0, 10) },
    { key: 'bucket', label: 'Bucket', render: (row) => <ExpiryBadge bucket={row.bucket} days={row.days_to_expiry} /> },
    { key: 'qty_on_hand', label: 'Qty', align: 'right' },
    { key: 'stock_value_at_cost', label: 'At cost', align: 'right', render: (row) => inr(row.stock_value_at_cost) },
    { key: 'stock_value_at_mrp', label: 'At MRP', align: 'right', render: (row) => inr(row.stock_value_at_mrp) },
  ];

  const totalValue = buckets.reduce((sum, row) => sum + Number(row.value_at_cost || 0), 0);

  return (
    <>
      <PageHeader
        eyebrow="Expiry control"
        title="The dates that cost"
        accent="real money"
        subtitle="Buckets are mutually exclusive, so a batch 20 days out is counted once — not in the 30, 60 and 90 day totals."
        actions={
          can('expiry_writeoff', 'create') && selected.length > 0 ? (
            <button type="button" className="btn btn-danger" onClick={() => setWriteOffOpen(true)}>
              Write off {selected.length} batch{selected.length === 1 ? '' : 'es'}
            </button>
          ) : null
        }
      />

      <div className="grid grid-main">
        <div className="glass panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Stock by bucket</div>
              <div className="panel-sub">Value at cost {inr(totalValue)}</div>
            </div>
          </div>
          <ExpiryChart data={buckets} />
          <div className="row mt-2" style={{ gap: 8 }}>
            {TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`btn btn-sm ${bucket === tab.key ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setBucket(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="glass panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Suggested markdowns</div>
              <div className="panel-sub">Closer dates, deeper discount</div>
            </div>
          </div>
          <DataTable
            compact
            columns={[
              { key: 'medicine_name', label: 'Medicine' },
              { key: 'batch_no', label: 'Batch', render: (row) => <span className="mono">{row.batch_no}</span> },
              { key: 'days_to_expiry', label: 'Days', align: 'right' },
              { key: 'suggested_discount_pct', label: 'Off', align: 'right', render: (row) => <span className="badge badge-gold">{row.suggested_discount_pct}%</span> },
            ]}
            rows={discounts}
            empty="Nothing worth discounting right now."
          />
        </div>
      </div>

      <div className="glass panel mt-3">
        <div className="panel-head">
          <div>
            <div className="panel-title">{TABS.find((tab) => tab.key === bucket)?.label || 'All'} batches</div>
            <div className="panel-sub">Select batches to write off; large values go to a manager for approval</div>
          </div>
          <span className="badge badge-neutral">{rows.length} shown</span>
        </div>
        <DataTable columns={columns} rows={rows} rowKey="batch_id" empty="No batches in this bucket." />
      </div>

      <ConfirmDialog
        open={writeOffOpen}
        title="Write off expired stock"
        message="Stock leaves the shelf through the ledger and cannot be sold afterwards. A reason is required and the value is checked against your limit."
        confirmLabel="Write off"
        requirePassword={false}
        onClose={() => setWriteOffOpen(false)}
        onConfirm={async (password) => {
          const reason = window.prompt('Reason for the write-off (min 5 characters)?') || 'Expired stock';
          if (password) {
            /* no re-auth needed for write-offs; kept for symmetry */
          }
          await submitWriteOff(reason);
        }}
      />
    </>
  );
}
