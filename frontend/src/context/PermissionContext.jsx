import { createContext, useContext, useMemo } from 'react';
import { useAuth } from './AuthContext.jsx';

const PermissionContext = createContext(null);

export function PermissionProvider({ children }) {
  const { user } = useAuth();

  const value = useMemo(() => {
    const set = new Set(
      (user?.permissions || []).map((permission) => `${permission.resource}:${permission.action}`),
    );

    const can = (resource, action) => set.has(`${resource}:${action}`);
    const canAny = (resource, actions = ['view']) => actions.some((action) => can(resource, action));
    const fieldMode = (key) => user?.fieldVisibility?.[key] || 'show';
    const limit = (key) => user?.limits?.[key] || { max: null, mode: 'block' };

    return {
      can,
      canAny,
      fieldMode,
      limit,
      permissions: set,
      roleName: user?.role_name || '',
      branchId: user?.primary_branch_id || null,
    };
  }, [user]);

  return <PermissionContext.Provider value={value}>{children}</PermissionContext.Provider>;
}

export function usePermissions() {
  const context = useContext(PermissionContext);
  if (!context) throw new Error('usePermissions must be used inside PermissionProvider');
  return context;
}
