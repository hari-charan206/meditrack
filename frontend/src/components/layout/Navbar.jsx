import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { usePermissions } from '../../context/PermissionContext.jsx';

export default function Navbar() {
  const { user, signOut } = useAuth();
  const { branchId } = usePermissions();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const initials = (user?.full_name || 'MT')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  return (
    <header className="topbar">
      <div className="topbar-branch">
        <span style={{ color: 'var(--gold-400)' }}>◈</span>
        Branch {branchId ? `#${branchId}` : 'all'} · {user?.data_scope || 'branch'} scope
      </div>
      <div className="topbar-spacer" />
      <div style={{ position: 'relative' }}>
        <button type="button" className="user-chip" onClick={() => setOpen((value) => !value)}>
          <span className="avatar">{initials}</span>
          <span style={{ textAlign: 'left' }}>
            <span className="user-name" style={{ display: 'block' }}>{user?.full_name}</span>
            <span className="user-role">{user?.role_name}</span>
          </span>
        </button>
        {open && (
          <div
            className="glass"
            style={{ position: 'absolute', right: 0, top: 46, width: 210, padding: 10, zIndex: 40 }}
          >
            <button type="button" className="btn btn-ghost btn-block" onClick={() => { setOpen(false); navigate('/account'); }}>
              Account & password
            </button>
            <button
              type="button"
              className="btn btn-danger btn-block mt-1"
              onClick={async () => {
                await signOut();
                navigate('/login');
              }}
            >
              Sign out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
