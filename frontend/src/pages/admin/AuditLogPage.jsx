import { useCallback, useEffect, useState } from 'react';
import PageHeader from '../../components/common/PageHeader.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import SearchBar from '../../components/common/SearchBar.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import { adminApi } from '../../api/index.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useDebounce } from '../../hooks/useDebounce.js';

const preview = (value) => {
  if (value == null) return '—';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
};

export default function AuditLogPage() {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [term, setTerm] = useState('');
  const debounced = useDebounce(term);
  const [page, setPage] = useState(1);

  const load = useCallback(() => {
    setLoading(true);
    adminApi
      .auditLog({ search: debounced || undefined, page })
      .then((res) => {
        setRows(res.data || []);
        setMeta(res.meta);
      })
      .catch((error) => toast.error(error.message))
      .finally(() => setLoading(false));
  }, [debounced, page, toast]);

  useEffect(load, [load]);

  const columns = [
    { key: 'changed_at', label: 'At', render: (row) => new Date(row.changed_at).toLocaleString('en-IN') },
    { key: 'changed_by_name', label: 'By', render: (row) => row.changed_by_name || <span className="mono">{row.changed_by}</span> },
    { key: 'action', label: 'Action', render: (row) => <strong>{row.action}</strong> },
    { key: 'table_name', label: 'Table', render: (row) => <span className="mono small">{row.table_name || '—'}</span> },
    { key: 'record_pk', label: 'Record', render: (row) => <span className="mono">{row.record_pk != null ? String(row.record_pk) : '—'}</span> },
    { key: 'old_values', label: 'Old', render: (row) => <span className="small mono muted">{preview(row.old_values)}</span> },
    { key: 'new_values', label: 'New', render: (row) => <span className="small mono muted">{preview(row.new_values)}</span> },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="The audit trail"
        subtitle="Append-only, written by the database itself. Search by user, table or record ID."
      />
      <div className="glass panel">
        <div className="panel-head">
          <div style={{ flex: 1, maxWidth: 420 }}>
            <SearchBar value={term} onChange={setTerm} placeholder="Search audit log…" />
          </div>
        </div>
        <DataTable columns={columns} rows={rows} rowKey="log_id" loading={loading} compact empty="No audit entries." />
        <Pagination page={meta?.page || 1} pages={meta?.pages || 1} total={meta?.total || 0} onChange={setPage} />
      </div>
    </>
  );
}
