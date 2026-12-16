import { usePermissions } from '../../context/PermissionContext.jsx';

/**
 * Hides UI the user may not use. This is convenience, not security: the API and
 * the database check the same permission again on the actual request.
 */
export default function PermissionGate({ resource, action = 'view', fallback = null, children }) {
  const { can } = usePermissions();
  return can(resource, action) ? children : fallback;
}
