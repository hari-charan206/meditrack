import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { usePermissions } from '../context/PermissionContext.jsx';

export default function ProtectedRoute({ children, resource, action = 'view' }) {
  const { user, booting } = useAuth();
  const { can } = usePermissions();
  const location = useLocation();

  if (booting) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', position: 'relative', zIndex: 2 }}>
        <div className="row" style={{ gap: 12, color: 'var(--mist)' }}>
          <img src="/logo.svg" alt="" width="34" height="34" />
          <span className="small">Restoring your session…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (resource && !can(resource, action)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return children;
}
