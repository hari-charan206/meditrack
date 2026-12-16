/**
 * Mirror of auth.permissions in the database (08_seed_data/810). The backend
 * never decides access on its own; it asks auth.fn_has_permission(), which is
 * the single source of truth. This list exists so a typo in a route is caught
 * here instead of silently becoming "denied by default".
 */
export const ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export'];

export const RESOURCES = [
  'users',
  'permissions',
  'medicines',
  'batches',
  'stock',
  'expiry_writeoff',
  'sales',
  'suppliers',
  'purchase_orders',
  'goods_receipt',
  'customers',
  'reports',
  'audit_logs',
];

export function isKnownPermission(resource, action) {
  return RESOURCES.includes(resource) && ACTIONS.includes(action);
}

/** Menu sections shown in the sidebar, in order, with the permission they need. */
export const NAV_SECTIONS = [
  { key: 'dashboard', label: 'Dashboard', path: '/', resource: 'reports', action: 'view' },
  { key: 'billing', label: 'Billing', path: '/billing', resource: 'sales', action: 'create' },
  { key: 'medicines', label: 'Medicines', path: '/medicines', resource: 'medicines', action: 'view' },
  { key: 'batches', label: 'Batches', path: '/inventory/batches', resource: 'batches', action: 'view' },
  { key: 'stock', label: 'Stock overview', path: '/inventory', resource: 'stock', action: 'view' },
  { key: 'expiry', label: 'Expiry monitor', path: '/inventory/expiry', resource: 'batches', action: 'view' },
  { key: 'adjustments', label: 'Adjustments', path: '/inventory/adjustments', resource: 'stock', action: 'view' },
  { key: 'reorder', label: 'Reorder suggestions', path: '/purchases', resource: 'purchase_orders', action: 'view' },
  { key: 'purchases', label: 'Purchase orders', path: '/purchases/orders', resource: 'purchase_orders', action: 'view' },
  { key: 'receipts', label: 'Goods receipt', path: '/purchases/receipts', resource: 'goods_receipt', action: 'view' },
  { key: 'suppliers', label: 'Suppliers', path: '/purchases/suppliers', resource: 'suppliers', action: 'view' },
  { key: 'reports', label: 'Reports', path: '/reports', resource: 'reports', action: 'view' },
  { key: 'users', label: 'Users', path: '/admin/users', resource: 'users', action: 'view' },
  { key: 'roles', label: 'Roles & matrix', path: '/admin/roles', resource: 'permissions', action: 'view' },
  { key: 'audit', label: 'Audit trail', path: '/admin/audit', resource: 'audit_logs', action: 'view' },
];
