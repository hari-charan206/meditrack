import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';

export default function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit(event) {
    event.preventDefault();
    setError(null);

    if (!username.trim() || !password) {
      setError('Username and password are required.');
      return;
    }

    setBusy(true);
    try {
      // Keep the session in the app's auth context: a full page reload would
      // drop the in-memory access token and bounce straight back here.
      await signIn(username.trim(), password);
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) {
      setError(err?.message || 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="bg-layer" />
      <div className="grain" />
      <div className="auth-card-wrap" style={{ position: 'relative', zIndex: 2, minHeight: '100vh' }}>
        <div className="glass panel" style={{ maxWidth: 420, width: '100%' }}>
          <div className="page-eyebrow">MediTrack</div>
          <h1 className="page-title">Sign in</h1>
          <p className="page-sub small" style={{ marginTop: -4 }}>Pharmacy counter · authenticated entry</p>

          <form onSubmit={submit} style={{ marginTop: 16 }}>
            <div className="field">
              <label className="field-label" htmlFor="username">Username</label>
              <input
                className="input"
                id="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                required
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="password">Password</label>
              <input
                className="input"
                id="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </div>

            {error && (
              <div className="badge badge-danger" style={{ display: 'block', marginTop: 6 }}>
                {error}
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={busy || !username.trim() || !password}
            >
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
