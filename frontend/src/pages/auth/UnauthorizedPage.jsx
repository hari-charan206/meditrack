import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { usePermissions } from '../../context/PermissionContext.jsx';

export default function UnauthorizedPage() {
  const { user } = useAuth();
  const { can } = usePermissions();
  // Roles without reports:view cannot open the dashboard, so send them to the
  // first screen they are actually allowed to use instead of another 403.
  const home = can('reports', 'view') ? '/' : can('sales', 'create') ? '/billing' : can('medicines', 'view') ? '/medicines' : '/login';

  return (
    <div style={{ position: 'relative', zIndex: 2, minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div className="bg-layer" />
      <div className="grain" />
      <div className="glass panel" style={{ maxWidth: 520, textAlign: 'center' }}>
        <div className="page-eyebrow" style={{ justifyContent: 'center' }}>Access denied</div>
        <h1 className="page-title">Not your counter</h1>
        <p className="page-sub" style={{ margin: '10px auto 0' }}>
          Your role{user ? ` (${user.role_name})` : ''} does not include this screen. Ask an administrator
          for a grant, a temporary override or a wider branch scope.
        </p>
        <div className="row mt-3" style={{ justifyContent: 'center' }}>
          <Link to={home} className="btn btn-primary">{home === '/' ? 'Back to dashboard' : 'Continue'}</Link>
          <Link to="/login" className="btn btn-ghost">Switch account</Link>
        </div>
      </div>
    </div>
  );
}
