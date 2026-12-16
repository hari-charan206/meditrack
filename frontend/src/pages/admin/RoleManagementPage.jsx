import { useCallback, useEffect, useState } from 'react';
import PageHeader from '../../components/common/PageHeader.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Badge from '../../components/common/Badge.jsx';
import Modal from '../../components/common/Modal.jsx';
import { adminApi } from '../../api/index.js';
import { useToast } from '../../context/ToastContext.jsx';
import { usePermissions } from '../../context/PermissionContext.jsx';

export default function RoleManagementPage() {
  const toast = useToast();
  const { can } = usePermissions();
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', adminPassword: '' });
  const [granted, setGranted] = useState(() => new Set());
  const [busy, setBusy] = useState(false);

  const loadRoles = useCallback(() => {
    setLoading(true);
    adminApi
      .roles()
      .then((res) => setRoles(res.data || []))
      .catch((error) => toast.error(error.message))
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(loadRoles, [loadRoles]);

  async function openRole(role) {
    setEditing(role);
    setOpen(true);
    setForm({ name: role.name, description: role.description || '', adminPassword: '' });
    setDetail(null);
    setGranted(new Set());
    setDetailLoading(true);
    try {
      const result = await adminApi.role(role.role_id);
      setDetail(result.data);
      setGranted(new Set((result.data.permissions || []).filter((p) => p.granted).map((p) => p.permission_id)));
    } catch (error) {
      toast.error(error.message);
    } finally {
      setDetailLoading(false);
    }
  }

  function toggle(permissionId) {
    setGranted((current) => {
      const next = new Set(current);
      if (next.has(permissionId)) next.delete(permissionId);
      else next.add(permissionId);
      return next;
    });
  }

  async function save(event) {
    event.preventDefault();
    if (!form.adminPassword) {
      toast.error('Re-enter your password to confirm role changes');
      return;
    }
    setBusy(true);
    try {
      await adminApi.updateRole(editing.role_id, {
        name: form.name,
        description: form.description,
        adminPassword: form.adminPassword,
      });
      await adminApi.setRolePermissions(editing.role_id, [...granted], form.adminPassword);
      toast.success(`Role ${form.name} updated`);
      setOpen(false);
      loadRoles();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  const grouped = (detail?.permissions || []).reduce((acc, permission) => {
    (acc[permission.resource] = acc[permission.resource] || []).push(permission);
    return acc;
  }, {});

  const columns = [
    { key: 'name', label: 'Role', render: (row) => <strong>{row.name}</strong> },
    { key: 'description', label: 'Description', render: (row) => <span className="small muted">{row.description || '—'}</span> },
    { key: 'is_system', label: 'Type', render: (row) => <Badge value={row.is_system ? 'system' : 'custom'} /> },
    { key: 'user_count', label: 'Users', align: 'right', render: (row) => row.user_count ?? 0 },
    { key: 'permission_count', label: 'Grants', align: 'right', render: (row) => row.permission_count ?? 0 },
    {
      key: 'actions',
      label: '',
      render: (row) => (
        <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
          {can('permissions', 'edit') && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => openRole(row)}>
              Edit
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
        title="Roles"
        accent="and permissions"
        subtitle="A role is a bundle of grants. Overrides, scopes and limits are attached on top of roles for each user."
      />

      <div className="glass panel">
        <DataTable columns={columns} rows={roles} rowKey="role_id" loading={loading} compact empty="No roles yet." />
      </div>

      <Modal
        open={open}
        title={editing ? `Edit role — ${editing.name}` : 'New role'}
        subtitle="Tick the grants this role carries, then confirm with your password."
        onClose={() => setOpen(false)}
      >
        <form onSubmit={save}>
          <div className="field">
            <span className="field-label">Name *</span>
            <input className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
          </div>
          <div className="field">
            <span className="field-label">Description</span>
            <input
              className="input"
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </div>

          <div className="muted" style={{ fontSize: '0.8rem', margin: '10px 0' }}>
            Grants ({granted.size} selected)
          </div>

          {detailLoading && <div className="empty-state">Loading grants…</div>}

          <div style={{ maxHeight: 320, overflowY: 'auto' }}>
            {Object.entries(grouped).map(([resource, permissions]) => (
              <div key={resource} className="field">
                <span className="field-label">{resource}</span>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap', marginTop: 2 }}>
                  {permissions.map((permission) => (
                    <label key={permission.permission_id} className="checkbox_row">
                      <input
                        type="checkbox"
                        checked={granted.has(permission.permission_id)}
                        onChange={() => toggle(permission.permission_id)}
                      />
                      <span className="small">{permission.action}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="field">
            <span className="field-label">Your password *</span>
            <input
              className="input"
              type="password"
              value={form.adminPassword}
              onChange={(event) => setForm({ ...form, adminPassword: event.target.value })}
              required
            />
            <div className="small muted">Role changes are re-authenticated and written to the audit log.</div>
          </div>

          <div className="modal-actions">
            <button type="submit" className="btn btn-primary" disabled={busy || !form.name || !form.adminPassword}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
