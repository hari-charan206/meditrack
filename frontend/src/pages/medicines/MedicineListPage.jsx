import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../../components/common/PageHeader.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import SearchBar from '../../components/common/SearchBar.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import ExpiryBadge from '../../components/common/ExpiryBadge.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import Modal from '../../components/common/Modal.jsx';
import { medicines } from '../../api/medicineApi.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { usePermissions } from '../../context/PermissionContext.jsx';

const inr = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function MedicineListPage() {
  const { can } = usePermissions();
  const [term, setTerm] = useState('');
  const debounced = useDebounce(term);
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ rows: [], meta: null });
  const [loading, setLoading] = useState(true);
  const [substitutes, setSubstitutes] = useState(null);

  useEffect(() => {
    setLoading(true);
    medicines
      .list({ search: debounced, page, pageSize: 15 })
      .then((result) => setData({ rows: result.data, meta: result.meta }))
      .finally(() => setLoading(false));
  }, [debounced, page]);

  const columns = [
    {
      key: 'name',
      label: 'Medicine',
      render: (row) => (
        <div>
          <Link to={`/medicines/${row.medicine_id}`} className="cell-main" style={{ textDecoration: 'none' }}>
            {row.name}
          </Link>
          <div className="small muted">{row.generic_name} · {row.strength} {row.dosage_form}</div>
        </div>
      ),
    },
    { key: 'sku', label: 'SKU', render: (row) => <span className="mono">{row.sku}</span> },
    { key: 'schedule', label: 'Schedule', render: (row) => <StatusBadge value={row.schedule} label={row.schedule === 'none' ? 'OTC' : `Sch ${row.schedule}`} /> },
    { key: 'available', label: 'Available', align: 'right', render: (row) => <strong>{Number(row.available).toFixed(0)}</strong> },
    {
      key: 'earliest_expiry',
      label: 'Earliest expiry',
      render: (row) =>
        row.earliest_expiry ? (
          <ExpiryBadge
            bucket={
              new Date(row.earliest_expiry) < new Date()
                ? 'expired'
                : (new Date(row.earliest_expiry) - Date.now()) / 86400000 <= 30
                  ? 'd30'
                  : 'safe'
            }
            days={Math.round((new Date(row.earliest_expiry) - Date.now()) / 86400000)}
          />
        ) : (
          <span className="muted">—</span>
        ),
    },
    { key: 'stock_value_mrp', label: 'Value (MRP)', align: 'right', render: (row) => inr(row.stock_value_mrp) },
    {
      key: 'actions',
      label: '',
      align: 'right',
      render: (row) => (
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={async () => {
            const result = await medicines.substitutes(row.medicine_id);
            setSubstitutes({ for: row.name, rows: result.data });
          }}
        >
          Substitutes
        </button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Catalogue"
        title="The medicine"
        accent="shelf"
        subtitle="Fuzzy search tolerates spelling mistakes: try “paracetmol”. Substitutes are matched by molecule, not brand."
        actions={can('medicines', 'create') && <Link className="btn btn-primary" to="/medicines/new">Add medicine</Link>}
      />

      <div className="glass panel">
        <div className="panel-head">
          <div style={{ flex: 1, maxWidth: 460 }}>
            <SearchBar value={term} onChange={(value) => { setTerm(value); setPage(1); }} placeholder="Search name, SKU or barcode…" />
          </div>
          <span className="badge badge-neutral">{data.meta?.total || 0} in catalogue</span>
        </div>

        <DataTable columns={columns} rows={data.rows} loading={loading} rowKey="medicine_id" empty="No medicine matches that search." />
        <Pagination page={data.meta?.page || 1} pages={data.meta?.pages || 1} total={data.meta?.total || 0} onChange={setPage} />
      </div>

      <Modal open={Boolean(substitutes)} title="Same molecule" subtitle={substitutes?.for} onClose={() => setSubstitutes(null)}>
        {substitutes?.rows?.length ? (
          <div className="stack" style={{ gap: 8 }}>
            {substitutes.rows.map((row) => (
              <div key={row.medicine_id} className="row-between glass-flat" style={{ padding: '10px 12px' }}>
                <div>
                  <strong className="small">{row.name}</strong>
                  <div className="small muted">{row.strength} · {row.schedule === 'none' ? 'OTC' : `Schedule ${row.schedule}`}</div>
                </div>
                <span className="badge badge-info">{Number(row.available).toFixed(0)} available</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-state">No alternative brand is stocked for this molecule.</div>
        )}
      </Modal>
    </>
  );
}
