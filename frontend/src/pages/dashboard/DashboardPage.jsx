import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../../components/common/PageHeader.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import SalesChart from '../../components/charts/SalesChart.jsx';
import ExpiryChart from '../../components/charts/ExpiryChart.jsx';
import { reports } from '../../api/reportApi.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { usePermissions } from '../../context/PermissionContext.jsx';

const inr = (value) =>
  `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

export default function DashboardPage() {
  const { user } = useAuth();
  const { can } = usePermissions();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    reports
      .dashboard()
      .then((result) => setData(result.data))
      .catch((loadError) => setError(loadError.message));
  }, []);

  const kpis = data?.kpis || {};

  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title="Good shift,"
        accent={user?.full_name?.split(' ')[0] || 'pharmacist'}
        subtitle="The counter, the shelves and the dates that matter — live from the database, not a nightly report."
        actions={
          <>
            {can('sales', 'create') && <Link className="btn btn-primary" to="/billing">New bill</Link>}
            {can('batches', 'view') && <Link className="btn btn-ghost" to="/inventory/expiry">Expiry monitor</Link>}
          </>
        }
      />

      {error && <div className="badge badge-danger">{error}</div>}

      <div className="stat-grid reveal in">
        <Stat label="Sales today" value={inr(kpis.sales_today)} hint={`${kpis.bills_today || 0} bills`} />
        <Stat label="Stock at cost" value={inr(kpis.stock_value)} hint="across live batches" />
        <Stat
          label="Expired value"
          value={inr(kpis.expired_value)}
          hint="sitting on the shelf"
          tone={Number(kpis.expired_value) > 0 ? 'down' : 'up'}
        />
        <Stat
          label="Near expiry"
          value={kpis.near_expiry_batches || 0}
          hint="batches inside 90 days"
          tone={Number(kpis.near_expiry_batches) > 0 ? 'down' : 'up'}
        />
        <Stat label="Low stock" value={kpis.low_stock_items || 0} hint="at or below reorder point" />
        <Stat label="Expiry signals" value={kpis.open_alerts || 0} hint="raised by stock movements" />
      </div>

      <div className="grid grid-main mt-3">
        <div className="glass panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Revenue, last 14 days</div>
              <div className="panel-sub">Daily billed value after returns are excluded</div>
            </div>
            <span className="badge badge-gold">7d {inr(kpis.sales_last_7)}</span>
          </div>
          <SalesChart data={data?.trend || []} />
        </div>

        <div className="glass panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Expiry exposure</div>
              <div className="panel-sub">Mutually exclusive buckets</div>
            </div>
          </div>
          <ExpiryChart data={data?.expiry || []} />
        </div>
      </div>

      <div className="grid grid-2 mt-3">
        <div className="glass panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Top medicines</div>
              <div className="panel-sub">Last 30 days by revenue</div>
            </div>
          </div>
          <div className="stack" style={{ gap: 10 }}>
            {(data?.topMedicines || []).map((medicine, index) => (
              <div key={medicine.name} className="row-between">
                <div className="row" style={{ gap: 12 }}>
                  <span className="mono muted">{String(index + 1).padStart(2, '0')}</span>
                  <span className="cell-main">{medicine.name}</span>
                </div>
                <div className="row" style={{ gap: 16 }}>
                  <span className="small muted">{medicine.units} units</span>
                  <strong>{inr(medicine.revenue)}</strong>
                </div>
              </div>
            ))}
            {(!data || data.topMedicines.length === 0) && <div className="empty-state">No sales in the window yet.</div>}
          </div>
        </div>

        <div className="glass panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Needs attention</div>
              <div className="panel-sub">Pushed live from database triggers</div>
            </div>
            {can('batches', 'view') && <Link className="btn btn-sm btn-ghost" to="/inventory/expiry">Expiry monitor</Link>}
          </div>
          <div className="stack" style={{ gap: 10 }}>
            {(data?.alerts || []).map((alert) => (
              <div key={alert.alert_id} className="glass-flat" style={{ padding: '10px 12px' }}>
                <div className="row-between">
                  <strong className="small">{alert.title}</strong>
                  <StatusBadge value={alert.severity} />
                </div>
                <div className="small muted mt-1">{alert.message}</div>
              </div>
            ))}
            {(!data || data.alerts.length === 0) && <div className="empty-state">Nothing screaming for attention. Good.</div>}
          </div>
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, hint, tone }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint && <div className={`stat-hint ${tone || ''}`}>{hint}</div>}
    </div>
  );
}
