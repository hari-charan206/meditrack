import { usePermissions } from '../context/PermissionContext.jsx';

/** Convenience wrapper so a component can write `const { can } = usePermission()`. */
export function usePermission() {
  return usePermissions();
}

export function useCan(resource, action) {
  const { can } = usePermissions();
  return can(resource, action);
}
