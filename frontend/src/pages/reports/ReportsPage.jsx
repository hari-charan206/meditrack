import { useCallback, useEffect, useRef, useState } from 'react';
import PageHeader from '../../components/common/PageHeader.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import DateRange from '../../components/common/DateRange.jsx';
import SelectInput from '../../components/common/SelectInput.jsx';
import { reports, getAccessToken } from '../../api/index.js';
import { useToast } from '../../context/ToastContext.jsx';
import { usePermissions } from '../../context/PermissionContext.jsx';

const reportDefs = [
  {
    key: 'expiryReport',
    kind: 'expiry-report',
    label: 'Expiry',
    hint: 'Expired batches and batches expiring within a chosen date range.',
    description: 'Batches past their expiry date, plus batches expiring inside the selected window.',
    fields: [
      { name: 'range', label: 'Expiry window', type: 'date' },
      { name: 'categoryId', label: 'Category', type: 'select', options: [] },
      {
        name: 'expiredOnly',
        label: 'Expired only',
        type: 'checkbox',
        options: [
          { label: 'Show only expired', value: 'expired' },
          { label: 'Include near-expiry', value: 'all' },
        ],
      },
    ],
  },
  {
    key: 'stockMovementReport',
    kind: 'stock-movement',
    label: 'Stock movement',
    hint: 'Quantity in and out per medicine, per month.',
    description: 'Takes and issues per medicine per month, from the stock ledger.',
    fields: [
      { name: 'range', label: 'Month range', type: 'month' },
      { name: 'categoryId', label: 'Category', type: 'select', options: [] },
    ],
  },
  {
    key: 'salesReport',
    kind: 'sales-report',
    label: 'Sales',
    hint: 'Sales by date, by medicine or by cashier.',
    description: 'Every completed sale line, filterable by date, medicine or cashier.',
    fields: [
      { name: 'range', label: 'Sale date', type: 'date' },
      { name: 'categoryId', label: 'Category', type: 'select', options: [] },
      { name: 'cashierId', label: 'Cashier', type: 'select', options: [] },
    ],
  },
  {
    key: 'purchaseGrnReport',
    kind: 'purchase-grn',
    label: 'Purchase & goods receipt',
    hint: 'By supplier and date range.',
    description: 'Purchase orders and the goods receipts raised against them, grouped by supplier.',
    fields: [
      { name: 'range', label: 'Document date', type: 'date' },
      { name: 'supplierId', label: 'Supplier', type: 'select', options: [] },
    ],
  },
  {
    key: 'adjustmentLossReport',
    kind: 'adjustment-loss',
    label: 'Expired / written-off loss',
    hint: 'Quantity and value lost, from Adjustments.',
    description: 'Quantity and value written off per batch, from stock adjustments.',
    fields: [
      { name: 'range', label: 'Adjustment date', type: 'date' },
      { name: 'categoryId', label: 'Category', type: 'select', options: [] },
      { name: 'supplierId', label: 'Supplier', type: 'select', options: [] },
    ],
  },
];

const rangeTypeFor = (reportKey) =>
  reportDefs.find((r) => r.key === reportKey)?.fields.find((f) => f.name === 'range')?.type || 'date';

const monthEnd = (month) => {
  const [year, mon] = String(month).split('-').map(Number);
  if (!year || !mon) return null;
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return `${year}-${String(mon).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
};

/** The date pickers hand back "from~to"; the API expects two separate dates. */
const buildQuery = (reportKey, filters = {}) => {
  const isMonth = rangeTypeFor(reportKey) === 'month';
  const [from = '', to = ''] = String(filters.range || '').split('~').map((part) => part.trim());
  return {
    fromDate: from ? (isMonth ? `${from}-01` : from) : undefined,
    toDate: to ? (isMonth ? monthEnd(to) : to) : undefined,
    categoryId: filters.categoryId || undefined,
    supplierId: filters.supplierId || undefined,
    cashierId: filters.cashierId || undefined,
    expiredOnly: reportKey === 'expiryReport' && filters.expiredOnly === 'expired' ? 'true' : undefined,
  };
};

const displayValue = (value) => {
  if (value == null) return '—';
  if (typeof value === 'object' && !Array.isArray(value)) return JSON.stringify(value);
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? value.toLocaleString('en-IN')
      : value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }
  return String(value);
};

const headerLabel = (key) =>
  key
    .replaceAll('_', ' ')
    .replace(/\b(d|id|qty|sku)\b/gi, (word) => word.toUpperCase())
    .replace(/^./, (char) => char.toUpperCase());

const inr = (value) => (value == null ? '—' : `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`);
const date = (value) => (value == null ? '—' : new Date(value).toLocaleDateString('en-IN'));
const days = (value) => (value == null ? '—' : String(value));
const integer = (value) => (value == null ? '—' : Number.isInteger(value) ? value.toLocaleString('en-IN') : value.toLocaleString('en-IN', { maximumFractionDigits: 2 }));

const columnFormatters = {
  value_at_cost: inr,
  value_at_mrp: inr,
  line_value: inr,
  line_cost: inr,
  line_margin: inr,
  bill_value: inr,
  po_value: inr,
  grn_value: inr,
  loss_value_at_cost: inr,
  loss_value_at_mrp: inr,
  qty_in: integer,
  qty_out: integer,
  net_change: integer,
  value_in: inr,
  value_out: inr,
  qty_sold: integer,
  qty_lost: integer,
  qty_remaining: integer,
  qty_ordered: integer,
  qty_received: integer,
  sale_date: date,
  recorded_at: date,
  invoice_no: (value) => value ?? '—',
  month_start: date,
  po_created_at: date,
  received_at: date,
  created_at: date,
  approved_at: date,
  applied_at: date,
  expiry_date: date,
  mfg_date: date,
  expected_at: date,
  supplier_invoice_date: date,
  review_days: integer,
  days_to_expiry: integer,
  lead_time_days: integer,
  margin_pct: (value) => (value == null ? '—' : `${value}%`),
  mom_change_pct: (value) => (value == null ? '—' : `${value}%`),
  price_change_pct: (value) => (value == null ? '—' : `${value}%`),
  on_time_pct: (value) => (value == null ? '—' : `${value}%`),
  total_units: integer,
  expired_units: integer,
  turnover_ratio: (value) => (value == null ? '—' : value.toFixed(2)),
  days_of_stock_left: integer,
  rank_by_revenue: integer,
  expired_batches: integer,
  near_expiry_batches: integer,
  stock_value_at_cost: inr,
  stock_value_at_mrp: inr,
  received_value: inr,
};

const columnRender = (key, value) => {
  const render = columnFormatters[key];
  if (render) return render(value);
  return displayValue(value);
};

export default function ReportsPage() {

  const toast = useToast();
  const { can } = usePermissions();
  const categoryOptionsRef = useRef([]);
  const supplierOptionsRef = useRef([]);
  const cashierOptionsRef = useRef([]);
  const [activeReport, setActiveReport] = useState(() => reportDefs[0]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [filters, setFilters] = useState({});
  const [optsLoading, setOptsLoading] = useState(false);

  const loadCommonOptions = useCallback(async () => {
    setOptsLoading(true);
    try {
      const [categories, suppliers, cashiers] = await Promise.all([
        reports.categories?.(),
        reports.suppliers?.(),
        reports.cashiers?.(),
      ].filter(Boolean)) || [[], [], []];

      categoryOptionsRef.current = (categories?.data || [])
        .map((c) => ({ value: c.category_id ?? c.id, label: c.name }))
        .sort((a, b) => String(a.label).localeCompare(String(b.label)));

      supplierOptionsRef.current = (suppliers?.data || [])
        .map((s) => ({ value: s.supplier_id ?? s.id, label: s.name }))
        .sort((a, b) => String(a.label).localeCompare(String(b.label)));

      cashierOptionsRef.current = (cashiers?.data || [])
        .map((u) => ({ value: u.user_id ?? u.id, label: u.name ?? u.display_name ?? u.email }))
        .sort((a, b) => String(a.label).localeCompare(String(b.label)));
    } finally {
      setOptsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCommonOptions();
  }, [loadCommonOptions]);

  const applyFilters = useCallback(
    (reportKey) => {
      setError('');
      setLoading(true);

      const query = buildQuery(reportKey, filters);

      // Only pass month-vs-date hints to the backend for the stock-movement report.
      if (reportKey === 'stockMovementReport') {
        query.groupBy = 'month';
      }

      if (!reports[reportKey]) {
        setError(`No report endpoint for ${reportKey}`);
        setLoading(false);
        return;
      }

              reports[reportKey]?.(query)
        .then((result) => {
          setRows(Array.isArray(result?.data) ? result.data : []);
          if (!result?.data || result.data.length === 0) {
            setError('No records match the current filters.');
          }
        })
        .catch((err) => {
          setError(err?.message || 'Failed to load report.');
          setRows([]);
        })
        .finally(() => setLoading(false));
    },
    [filters],
  );

  const exportCsv = useCallback(async () => {
    setExporting(true);
    try {
      const token = getAccessToken();
      const query = buildQuery(activeReport.key, filters);
      if (activeReport.key === 'stockMovementReport') query.groupBy = 'month';
      const search = new URLSearchParams(
        Object.entries(query).filter(([, value]) => value !== undefined && value !== null && value !== ''),
      ).toString();
      const response = await fetch(`/api/reports/export/${activeReport.kind}${search ? `?${search}` : ''}`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!response.ok) {
        let msg = `Export failed (${response.status})`;
        try {
          const body = await response.json();
          msg = body?.error?.message || msg;
        } catch {
          /* ignore */
        }
        throw new Error(msg);
      }

      const blob = await response.blob();
      const disposition = response.headers.get('Content-Disposition') || '';
      const filename =
        /filename="([^"]+)"/.exec(disposition)?.[1] || `meditrack-${activeReport.kind}-${new Date().toISOString().slice(0, 10)}.csv`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Exported ${filename}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setExporting(false);
    }
  }, [activeReport, filters, toast]);

  // Load the selected report on first paint and whenever the tab changes, so
  // the table never sits on "Loading…" with every button disabled.
  const applyFiltersRef = useRef(applyFilters);
  applyFiltersRef.current = applyFilters;
  useEffect(() => {
    applyFiltersRef.current(activeReport.key);
  }, [activeReport.key]);

  const handleFilterChange = (name, value) => {
    setFilters((prev) => ({ ...prev, [name]: value }));
  };

  const handleFilterApply = () => {
    applyFilters(activeReport.key);
  };

  const handleFilterReset = () => {
    setFilters({});
    setError('');
    setRows([]);
  };

  const currentCategoryOptions = categoryOptionsRef.current;
  const currentSupplierOptions = supplierOptionsRef.current;
  const currentCashierOptions = cashierOptionsRef.current;

  const isFilterEmpty = () => Object.values(filters).every((v) => v == null || v === '');

  // Columns: show the best columns for human-readable tables. The report
  // endpoints return the full view row, but we only want a consistent,
  // readable set per report.
  const columnsForReport = {
    expiryReport: [
      { key: 'expiry_group', label: 'Status', render: (row) => row.expiry_group ?? '—' },
      { key: 'batch_no', label: 'Batch', render: (row) => row.batch_no ?? '—' },
      { key: 'sku', label: 'SKU', render: (row) => row.sku ?? '—' },
      { key: 'medicine_name', label: 'Medicine', render: (row) => row.medicine_name ?? '—' },
      { key: 'branch_code', label: 'Branch', render: (row) => row.branch_code ?? '—' },
      { key: 'supplier_name', label: 'Supplier', render: (row) => row.supplier_name ?? '—' },
      { key: 'qty_remaining', label: 'Qty remaining', align: 'right', render: (row) => columnRender('qty_remaining', row.qty_remaining) },
      { key: 'cost_price', label: 'Cost', align: 'right', render: (row) => columnRender('value_at_cost', row.cost_price) },
      { key: 'mrp', label: 'MRP', align: 'right', render: (row) => columnRender('value_at_mrp', row.mrp) },
      { key: 'value_at_cost', label: 'Value @ cost', align: 'right', render: (row) => columnRender('value_at_cost', row.value_at_cost) },
      { key: 'value_at_mrp', label: 'Value @ MRP', align: 'right', render: (row) => columnRender('value_at_mrp', row.value_at_mrp) },
      { key: 'mfg_date', label: 'Mfg', align: 'right', render: (row) => columnRender('mfg_date', row.mfg_date) },
      { key: 'expiry_date', label: 'Expiry', align: 'right', render: (row) => columnRender('expiry_date', row.expiry_date) },
      { key: 'days_to_expiry', label: 'Days to expiry', align: 'right', render: (row) => columnRender('days_to_expiry', row.days_to_expiry) },
    ],
    stockMovementReport: [
      { key: 'sku', label: 'SKU', render: (row) => row.sku ?? '—' },
      { key: 'medicine_name', label: 'Medicine', render: (row) => row.medicine_name ?? '—' },
      { key: 'branch_code', label: 'Branch', render: (row) => row.branch_code ?? '—' },
      { key: 'year', label: 'Year', align: 'right', render: (row) => row.year != null ? String(row.year) : '—' },
      { key: 'month', label: 'Month', align: 'right', render: (row) => row.month != null ? String(row.month).padStart(2, '0') : '—' },
      { key: 'month_start', label: 'Month start', align: 'right', render: (row) => columnRender('month_start', row.month_start) },
      { key: 'qty_in', label: 'Qty in', align: 'right', render: (row) => columnRender('qty_in', row.qty_in) },
      { key: 'qty_out', label: 'Qty out', align: 'right', render: (row) => columnRender('qty_out', row.qty_out) },
      { key: 'net_change', label: 'Net change', align: 'right', render: (row) => columnRender('net_change', row.net_change) },
      { key: 'value_in', label: 'Value in', align: 'right', render: (row) => columnRender('value_in', row.value_in) },
      { key: 'value_out', label: 'Value out', align: 'right', render: (row) => columnRender('value_out', row.value_out) },
    ],
    salesReport: [
      { key: 'sale_date', label: 'Date', align: 'right', render: (row) => columnRender('sale_date', row.sale_date) },
      { key: 'invoice_no', label: 'Invoice', render: (row) => columnRender('invoice_no', row.invoice_no) },
      { key: 'branch_code', label: 'Branch', render: (row) => row.branch_code ?? '—' },
      { key: 'supplier_name', label: 'Supplier', render: (row) => row.supplier_name ?? '—' },
      { key: 'customer_name', label: 'Customer', render: (row) => row.customer_name ?? '—' },
      { key: 'cashier_name', label: 'Cashier', render: (row) => row.cashier_name ?? '—' },
      { key: 'medicine_name', label: 'Medicine', render: (row) => row.medicine_name ?? '—' },
      { key: 'category_name', label: 'Category', render: (row) => row.category_name ?? '—' },
      { key: 'manufacturer_name', label: 'Manufacturer', render: (row) => row.manufacturer_name ?? '—' },
      { key: 'qty_sold', label: 'Qty sold', align: 'right', render: (row) => columnRender('qty_sold', row.qty_sold) },
      { key: 'unit_price', label: 'Unit price', align: 'right', render: (row) => columnRender('line_value', row.unit_price) },
      { key: 'line_value', label: 'Line value', align: 'right', render: (row) => columnRender('line_value', row.line_value) },
      { key: 'line_cost', label: 'Line cost', align: 'right', render: (row) => columnRender('line_cost', row.line_cost) },
      { key: 'line_margin', label: 'Line margin', align: 'right', render: (row) => columnRender('line_margin', row.line_margin) },
      { key: 'tax_total', label: 'Tax total', align: 'right', render: (row) => columnRender('bill_value', row.tax_total) },
      { key: 'round_off', label: 'Round off', align: 'right', render: (row) => columnRender('bill_value', row.round_off) },
      { key: 'bill_value', label: 'Bill value', align: 'right', render: (row) => columnRender('bill_value', row.bill_value) },
      { key: 'payment_status', label: 'Payment', render: (row) => row.payment_status ?? '—' },
      { key: 'recorded_at', label: 'Recorded at', align: 'right', render: (row) => columnRender('recorded_at', row.recorded_at) },
    ],
    purchaseGrnReport: [
      { key: 'po_no', label: 'PO no', render: (row) => row.po_no ?? '—' },
      { key: 'supplier_name', label: 'Supplier', render: (row) => row.supplier_name ?? '—' },
      { key: 'supplier_code', label: 'Supplier code', render: (row) => row.supplier_code ?? '—' },
      { key: 'branch_code', label: 'Branch', render: (row) => row.branch_code ?? '—' },
      { key: 'po_status', label: 'PO status', render: (row) => row.po_status ?? '—' },
      { key: 'requested_by_name', label: 'Requested by', render: (row) => row.requested_by_name ?? '—' },
      { key: 'expected_at', label: 'Expected', align: 'right', render: (row) => columnRender('expected_at', row.expected_at) },
      { key: 'po_value', label: 'PO value', align: 'right', render: (row) => columnRender('po_value', row.po_value) },
      { key: 'po_created_at', label: 'PO created', align: 'right', render: (row) => columnRender('po_created_at', row.po_created_at) },
      { key: 'grn_no', label: 'GRN no', render: (row) => row.grn_no ?? '—' },
      { key: 'received_by_name', label: 'Received by', render: (row) => row.received_by_name ?? '—' },
      { key: 'grn_value', label: 'GRN value', align: 'right', render: (row) => columnRender('grn_value', row.grn_value) },
      { key: 'received_at', label: 'Received at', align: 'right', render: (row) => columnRender('received_at', row.received_at) },
      { key: 'supplier_invoice_no', label: 'Supplier invoice', render: (row) => row.supplier_invoice_no ?? '—' },
    ],
    adjustmentLossReport: [
      { key: 'adjustment_id', label: 'Adj ID', render: (row) => row.adjustment_id != null ? String(row.adjustment_id) : '—' },
      { key: 'batch_no', label: 'Batch', render: (row) => row.batch_no ?? '—' },
      { key: 'medicine_name', label: 'Medicine', render: (row) => row.medicine_name ?? '—' },
      { key: 'category_name', label: 'Category', render: (row) => row.category_name ?? '—' },
      { key: 'branch_code', label: 'Branch', render: (row) => row.branch_code ?? '—' },
      { key: 'sku', label: 'SKU', render: (row) => row.sku ?? '—' },
      { key: 'qty_lost', label: 'Qty lost', align: 'right', render: (row) => columnRender('qty_lost', row.qty_lost) },
      { key: 'unit_cost', label: 'Unit cost', align: 'right', render: (row) => columnRender('value_at_cost', row.unit_cost) },
      { key: 'loss_value_at_cost', label: 'Loss @ cost', align: 'right', render: (row) => columnRender('loss_value_at_cost', row.loss_value_at_cost) },
      { key: 'loss_value_at_mrp', label: 'Loss @ MRP', align: 'right', render: (row) => columnRender('loss_value_at_mrp', row.loss_value_at_mrp) },
      { key: 'reason', label: 'Reason', render: (row) => row.reason ?? '—' },
      { key: 'status', label: 'Status', render: (row) => row.status ?? '—' },
      { key: 'created_by_name', label: 'Created by', render: (row) => row.created_by_name ?? '—' },
      { key: 'approved_by_name', label: 'Approved by', render: (row) => row.approved_by_name ?? '—' },
      { key: 'created_at', label: 'Created', align: 'right', render: (row) => columnRender('created_at', row.created_at) },
      { key: 'applied_at', label: 'Applied', align: 'right', render: (row) => columnRender('applied_at', row.applied_at) },
      { key: 'review_days', label: 'Review days', align: 'right', render: (row) => columnRender('review_days', row.review_days) },
    ],
  };

  const renderFilterForReport = (def) => (
    <>
      {def.fields.map((field) => {
        if (field.type === 'select') {
          const options =
            field.name === 'categoryId'
              ? currentCategoryOptions
              : field.name === 'supplierId'
              ? currentSupplierOptions
              : field.name === 'cashierId'
              ? currentCashierOptions
              : [];
          return (
              <SelectInput
              key={field.name}
              label={field.label}
              name={field.name}
              value={filters[field.name]}
              options={options}
              onChange={(value) => handleFilterChange(field.name, value)}
            />
          );
        }
        if (field.type === 'checkbox') {
          return (
            <div key={field.name} className="control-row">
              <span className="control-label">{field.label}</span>
              <div className="control-options">
                {field.options.map((opt) => (
                  <label key={opt.value} className="radio">
                    <input
                      type="radio"
                      name={field.name}
                      value={opt.value}
                      checked={filters[field.name] === opt.value}
                      onChange={() => handleFilterChange(field.name, opt.value)}
                    />
                    {opt.label}
                  </label>
                ))}
                {field.options.length === 0 && (
                  <span className="muted">No filter options available</span>
                )}
              </div>
            </div>
          );
        }
        // date / month
        return (
            <DateRange
            key={field.name}
            label={field.label}
            type={field.type === 'month' ? 'month' : 'date'}
            value={filters[field.name] ?? ''}
            onChange={(value) => handleFilterChange(field.name, value)}
          />
        );
      })}
    </>
  );

  return (
    <>
      <PageHeader
        eyebrow="Analytics"
        title="Reports"
        subtitle={activeReport.hint}
        actions={
          can('reports', 'export') && (
            <button type="button" className="btn btn-primary" disabled={loading || exporting} onClick={exportCsv}>
              {exporting ? 'Exporting...' : 'Export CSV'}
            </button>
          )
        }
      />

      <div className="report-page">
        <div className="report-switch">
          {reportDefs.map((def) => (
            <button
              key={def.key}
              type="button"
              className={`report-switch-item ${activeReport.key === def.key ? 'active' : ''}`}
              onClick={() => {
                setActiveReport(def);
                setError('');
                setRows([]);
              }}
            >
              {def.label}
            </button>
          ))}
        </div>

        <div className="report-panel">
          <div className="report-panel-head">
            <div>
              <div className="report-panel-title">{activeReport.label}</div>
              <div className="report-panel-sub">{activeReport.description}</div>
            </div>
            <div className="report-panel-actions">
              <button type="button" className="btn btn-ghost" disabled={isFilterEmpty()} onClick={handleFilterReset}>
                Reset filters
              </button>
              <button type="button" className="btn btn-primary" disabled={loading} onClick={handleFilterApply}>
                Apply filters
              </button>
            </div>
          </div>

          {optsLoading ? (
            <div className="report-empty">Loading categories, suppliers & cashiers…</div>
          ) : (
            <div className="report-filters">{renderFilterForReport(activeReport)}</div>
          )}

          {error && <div className="report-error">{error}</div>}

          <DataTable
            columns={columnsForReport[activeReport.key] || []}
            rows={rows}
            loading={loading}
            empty="No records."
            virtualized
            density="compact"
          />
        </div>
      </div>
    </>
  );
}

// Keep the export URL helper in sync with the backend route names.
const _exportUrlFor = (kind) => `/api/reports/export/${kind}`;
