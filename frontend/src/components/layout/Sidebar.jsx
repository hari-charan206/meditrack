import { NavLink } from 'react-router-dom';
import { usePermissions } from '../../context/PermissionContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

const SECTIONS = [
  { label: 'Overview', items: [{ to: '/', label: 'Dashboard', resource: 'reports', action: 'view', end: true }] },
  {
    label: 'Pharmacy floor',
    items: [{ to: '/billing', label: 'Billing', resource: 'sales', action: 'create' }],
  },
  {
    label: 'Stock',
    items: [
      { to: '/medicines', label: 'Medicines', resource: 'medicines', action: 'view' },
      { to: '/inventory/batches', label: 'Batches', resource: 'batches', action: 'view' },
      { to: '/inventory', label: 'Stock overview', resource: 'stock', action: 'view', end: true },
      { to: '/inventory/expiry', label: 'Expiry monitor', resource: 'batches', action: 'view' },
      { to: '/inventory/adjustments', label: 'Adjustments', resource: 'stock', action: 'view' },
    ],
  },
  {
    label: 'Procurement',
    items: [
      { to: '/purchases', label: 'Reorder suggestions', resource: 'purchase_orders', action: 'view', end: true },
      { to: '/purchases/orders', label: 'Purchase orders', resource: 'purchase_orders', action: 'view' },
      { to: '/purchases/receipts', label: 'Goods receipt', resource: 'goods_receipt', action: 'view' },
      { to: '/purchases/suppliers', label: 'Suppliers', resource: 'suppliers', action: 'view' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/admin/users', label: 'Users', resource: 'users', action: 'view' },
      { to: '/admin/roles', label: 'Roles & matrix', resource: 'permissions', action: 'view' },
      { to: '/admin/audit', label: 'Audit trail', resource: 'audit_logs', action: 'view' },
    ],
  },
];

export default function Sidebar() {
  const { can } = usePermissions();
  const { user } = useAuth();

  return (
    <aside className="sidebar">
      <div className="brand">
        <img src="/logo.svg" alt="" />
        <div>
          <div className="brand-name">MediTrack</div>
          <div className="brand-tag">Pharmacy intelligence</div>
        </div>
      </div>

      <nav style={{ display: 'flex', flexDirection: 'column', gap: 2, overflowY: 'auto' }}>
        {SECTIONS.map((section) => {
          const visible = section.items.filter((item) => can(item.resource, item.action));
          if (visible.length === 0) return null;
          return (
            <div key={section.label}>
              <div className="nav-group-label">{section.label}</div>
              {visible.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                >
                  <span className="nav-dot" />
                  {item.label}
                </NavLink>
              ))}
            </div>
          );
        })}
      </nav>

      <div className="sidebar-foot">
        Signed in as <strong style={{ color: 'var(--mist)' }}>{user?.role_name}</strong>
        <br />
        Every action is audited.
      </div>
    </aside>
  );
}
