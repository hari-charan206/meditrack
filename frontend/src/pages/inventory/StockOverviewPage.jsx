import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../../components/common/PageHeader.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import SearchBar from '../../components/common/SearchBar.jsx';
import Page from '../../components/common/ExpiryBadge.jsx';
import ExportButton from '../../components/common/ExportButton.jsx';
import StockChart from '../../components/charts/StockChart.jsx';
import { inventory } from '../../api/inventoryApi.js';
import { reports } from '../../api/reportApi.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { usePermissions } from '../../context/PermissionContext.jsx';

const inr = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

export default function StockOverviewPage() {
  const { fieldMode, can } = usePermissions();
  const [term, setTerm] = useState('');
  const debounced = useDebounce(term);
  const [rows, setRows] = useState([]);
  const [turnover, setTurnover] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    inventory
      .overview({ search: debounced, pageSize: 40 })
      .then((result) => setRows(result.data))
      .finally(() => setLoading(false));
  }, [debounced]);

  useEffect(() => {
    reports.stockTurnover().then((result) => setTurnover(result.data.slice(0, 10))).catch(() => {});
  }, []);

  const showCost = fieldMode('cost_price') === 'show';

  const columns = [
    { key: 'medicine_name', label: 'Medicine', render: (row) => <span className="cell-main">{row.medicine_name}</span> },
    { key: 'sku', label: 'SKU', render: (row) => <span className="mono">{row.sku}</span> },
    { key: 'branch_code', label: 'Branch' },
    { key: 'qty_on_hand', label: 'On hand', align: 'right', render: (row) => <strong>{Number(row.qty_on_hand).toFixed(0)}</strong> },
    { key: 'reorder_point', label: 'Reorder at', align: 'right', render: (row) => Number(row.reorder_point).toFixed(0) },
    {
      key: 'stock_value_at_cost',
      label: 'Value at cost',
      align: 'right',
      render: (row) => (showCost ? inr(row.stock_value_at_cost) : <span className="muted">hidden</span>),
    },
    {
      key: 'earliest_expiry',
      label: 'Next expiry',
      render: (row) =>
        row.earliest_expiry ? (
          <Page
            bucket={row.expired_batches > 0 ? 'expired' : row.near_expiry_batches > 0 ? 'd60' : 'safe'}
            days={Math.round((new Date(row.earliest_expiry) - Date.now()) / 86400000)}
          />
        ) : (
          <span className="muted">—</span>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Inventory"
        title="What is actually"
        accent="on the shelves"
        subtitle="One row per medicine and branch, from the batch ledger — not a hand-maintained number."
        actions={
          <>
            {can('stock', 'edit') && <Link className="btn btn-ghost" to="/inventory/adjustments">Adjust stock</Link>}
            {can('reports', 'export') && <ExportButton path={reports.exportUrl('stock')} filename="meditrack-stock.csv" />}
          </>
        }
      />

      <div className="grid grid-main">
        <div className="glass panel">
          <div className="panel-head" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: 1, maxWidth: 420 }}>
              <div className="panel-title">Stock position</div>
              <div className="panel-sub">Search by name or SKU</div>
              <div className="mt-1"><SearchBar value={term} onChange={setTerm} placeholder="Search stock…" /></div>
            </div>
            <span className="badge badge-neutral">{rows.length} rows</span>
          </div>
          <DataTable columns={columns} rows={rows} loading={loading} rowKey="medicine_id" empty="No stock matches that search." />
        </div>

        <div className="glass panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Slowest turnover</div>
              <div className="panel-sub">Days of cover left, lowest first</div>
            </div>
          </div>
          <StockChart data={turnover} />
          {!showCost && <div className="small muted mt-2">Cost values are hidden for your role.</div>}
        </div>
      </div>
    </>
  );
}
