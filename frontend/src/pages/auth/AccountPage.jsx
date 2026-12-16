import { useState } from 'react';
import PageHeader from '../../components/common/PageHeader.jsx';
import { changePassword } from '../../api/authApi.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';

export default function AccountPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (next !== confirm) {
      toast.error('The new passwords do not match');
      return;
    }
    setBusy(true);
    try {
      await changePassword(current, next);
      toast.success('Password changed. Other sessions were signed out.');
      setCurrent('');
      setNext('');
      setConfirm('');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Your account"
        title="Identity and"
        accent="credentials"
        subtitle="Changing your password signs out every other device immediately."
      />
      <div className="grid grid-main">
        <div className="glass panel">
          <div className="panel-head"><div className="panel-title">Change password</div></div>
          <form onSubmit={submit} style={{ maxWidth: 420 }}>
            <div className="field">
              <label className="field-label">Current password</label>
              <input className="input" type="password" value={current} onChange={(event) => setCurrent(event.target.value)} required />
            </div>
            <div className="field">
              <label className="field-label">New password (min 8 characters)</label>
              <input className="input" type="password" value={next} onChange={(event) => setNext(event.target.value)} required minLength={8} />
            </div>
            <div className="field">
              <label className="field-label">Confirm new password</label>
              <input className="input" type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} required minLength={8} />
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy || next.length < 8}>
              {busy ? 'Saving…' : 'Update password'}
            </button>
          </form>
        </div>

        <div className="glass panel">
          <div className="panel-head"><div className="panel-title">Your access</div></div>
          <div className="stack small">
            <div className="row-between"><span className="muted">Name</span><strong>{user?.full_name}</strong></div>
            <div className="row-between"><span className="muted">Username</span><span className="mono">{user?.username}</span></div>
            <div className="row-between"><span className="muted">Role</span><span>{user?.role_name}</span></div>
            <div className="row-between"><span className="muted">Data scope</span><span>{user?.data_scope}</span></div>
            <div className="row-between"><span className="muted">Branch</span><span>{user?.primary_branch_id ? `#${user.primary_branch_id}` : 'all'}</span></div>
            <hr className="divider" />
            <div className="muted">Permissions held: {(user?.permissions || []).length}</div>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {(user?.permissions || []).slice(0, 24).map((permission) => (
                <span key={`${permission.resource}:${permission.action}`} className="badge badge-neutral">
                  {permission.resource}:{permission.action}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
