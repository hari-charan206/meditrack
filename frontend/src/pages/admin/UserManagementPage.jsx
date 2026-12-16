import { useCallback, useEffect, useState } from 'react';
import PageHeader from '../../components/common/PageHeader.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Modal from '../../components/common/Modal.jsx';
import { adminApi } from '../../api/index.js';
import { useToast } from '../../context/ToastContext.jsx';
import { usePermissions } from '../../context/PermissionContext.jsx';

const emptyForm = {
  user_id: null,
  username: '',
  password: '',
  full_name: '',
  email: '',
  role_id: '',
  primary_branch_id: '',
  data_scope: 'single',
  adminPassword: '',
};

export default function UserManagementPage() {
  const toast = useToast();
  const { can } = usePermissions();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [branches, setBranches] = useState([]);
  const [roles, setRoles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [deactivating, setDeactivating] = useState(null);
  const [deactivatePassword, setDeactivatePassword] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    adminApi
      .users()
      .then((res) => setUsers(res.data || []))
      .catch((error) => toast.error(error.message))
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(load, [load]);

  useEffect(() => {
    adminApi.branches().then((res) => setBranches(res.data || [])).catch(() => {});
    adminApi.roles().then((res) => setRoles(res.data || [])).catch(() => {});
  }, []);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      if (form.user_id) {
        await adminApi.updateUser(form.user_id, {
          full_name: form.full_name,
          email: form.email || null,
          role_id: form.role_id || null,
          branch_id: form.primary_branch_id || null,
          scope: form.data_scope,
          adminPassword: form.adminPassword,
        });
        toast.success('User updated');
      } else {
        await adminApi.createUser({
          username: form.username,
          password: form.password,
          full_name: form.full_name,
          email: form.email || null,
          role_id: form.role_id,
          branch_id: form.primary_branch_id || null,
          scope: form.data_scope,
        });
        toast.success('User created');
      }
      setOpen(false);
      setForm(emptyForm);
      load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeactivate() {
    if (!deactivating) return;
    setBusy(true);
    try {
      await adminApi.deleteUser(deactivating.user_id, deactivatePassword);
      toast.success(`${deactivating.username} disabled`);
      setDeactivating(null);
      setDeactivatePassword('');
      load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  const columns = [
    { key: 'username', label: 'Username', render: (row) => <span className="mono">{row.username}</span> },
    { key: 'full_name', label: 'Name', render: (row) => row.full_name || <span className="muted">—</span> },
    { key: 'role_name', label: 'Role', render: (row) => row.role_name || '—' },
    { key: 'data_scope', label: 'Scope', render: (row) => row.data_scope || 'single' },
    {
      key: 'branch_code',
      label: 'Branch',
      render: (row) => row.branch_code || (row.primary_branch_id ? `#${row.primary_branch_id}` : <span className="muted">all</span>),
    },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge value={row.is_active ? 'active' : 'inactive'} /> },
    {
      key: 'last_login_at',
      label: 'Last login',
      render: (row) => (row.last_login_at ? new Date(row.last_login_at).toLocaleString('en-IN') : <span className="muted">never</span>),
    },
    {
      key: 'actions',
      label: '',
      render: (row) => (
        <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
          {can('users', 'edit') && (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                setForm({
                  ...emptyForm,
                  user_id: row.user_id,
                  username: row.username,
                  full_name: row.full_name || '',
                  email: row.email || '',
                  role_id: row.role_id || '',
                  primary_branch_id: row.primary_branch_id || '',
                  data_scope: row.data_scope || 'single',
                });
                setOpen(true);
              }}
            >
              Edit
            </button>
          )}
          {can('users', 'delete') && row.is_active && (
            <button type="button" className="btn btn-sm btn-danger" onClick={() => setDeactivating(row)}>
              Disable
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="People"
        accent="and their roles"
        subtitle="Walk-up staff get one branch; procurement can see all branches. Passwords are hashed with node scrypt and never stored in plain text."
        actions={
          can('users', 'create') && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setForm(emptyForm);
                setOpen(true);
              }}
            >
              Add user
            </button>
          )
        }
      />

      <div className="glass panel">
        <DataTable columns={columns} rows={users} rowKey="user_id" loading={loading} compact empty="No users yet." />
      </div>

      <Modal
        open={open}
        title={form.user_id ? `Edit user — ${form.username}` : 'New user'}
        subtitle="Changing who someone is signs them out of other devices"
        onClose={() => setOpen(false)}
      >
        <form onSubmit={submit}>
          <div className="field">
            <span className="field-label">Username *</span>
            <input
              className="input"
              value={form.username}
              onChange={(event) => setForm({ ...form, username: event.target.value })}
              disabled={Boolean(form.user_id)}
              required
            />
          </div>
          <div className="field">
            <span className="field-label">Full name *</span>
            <input className="input" value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} required />
          </div>
          <div className="field">
            <span className="field-label">Email</span>
            <input className="input" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </div>
          {!form.user_id && (
            <div className="field">
              <span className="field-label">Password *</span>
              <input
                className="input"
                type="password"
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                required
                minLength="8"
              />
              <div className="small muted">Minimum 8 characters.</div>
            </div>
          )}
          <div className="field">
            <span className="field-label">Role</span>
            <select className="select" value={form.role_id} onChange={(event) => setForm({ ...form, role_id: event.target.value })} required>
              <option value="">Choose…</option>
              {roles.map((role) => (
                <option key={role.role_id} value={role.role_id}>
                  {role.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <span className="field-label">Data scope</span>
            <select className="select" value={form.data_scope} onChange={(event) => setForm({ ...form, data_scope: event.target.value })}>
              <option value="single">Single branch</option>
              <option value="all">All branches</option>
            </select>
          </div>
          <div className="field">
            <span className="field-label">Default branch</span>
            <select
              className="select"
              value={form.primary_branch_id}
              onChange={(event) => setForm({ ...form, primary_branch_id: event.target.value })}
            >
              <option value="">All branches</option>
              {branches.map((branch) => (
                <option key={branch.branch_id} value={branch.branch_id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </div>
          {form.user_id && (
            <div className="field">
              <span className="field-label">Your password *</span>
              <input
                className="input"
                type="password"
                value={form.adminPassword}
                onChange={(event) => setForm({ ...form, adminPassword: event.target.value })}
                required
              />
              <div className="small muted">Admin writes are re-authenticated and audited.</div>
            </div>
          )}
          <div className="modal-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={busy || !form.username || !form.full_name || !form.role_id || (form.user_id ? !form.adminPassword : !form.password)}
            >
              {busy ? 'Saving…' : form.user_id ? 'Save changes' : 'Create user'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={!!deactivating} title={`Disable ${deactivating?.username || ''}`} subtitle="Sessions are revoked immediately" onClose={() => setDeactivating(null)}>
        <div className="field">
          <span className="field-label">Your password *</span>
          <input className="input" type="password" value={deactivatePassword} onChange={(event) => setDeactivatePassword(event.target.value)} />
          <div className="small muted">Deactivation is re-authenticated and written to the audit log.</div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-danger" disabled={busy || !deactivatePassword} onClick={confirmDeactivate}>
            {busy ? 'Working…' : 'Disable user'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setDeactivating(null)}>
            Cancel
          </button>
        </div>
      </Modal>
    </>
  );
}
