import { useState } from 'react';
import { Link } from 'react-router-dom';
import { forgotPassword } from '../../api/index.js';
import GlitterBackground from '../../components/layout/GlitterBackground.jsx';

export default function ForgotPasswordPage() {
  const [username, setUsername] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await forgotPassword(username.trim());
      setSent(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="bg-layer" />
      <div className="grain" />
      <GlitterBackground />
      <div className="auth-shell" style={{ gridTemplateColumns: '1fr' }}>
        <section className="auth-card-wrap">
          <div className="glass auth-card">
            <div className="page-eyebrow">Account recovery</div>
            <h2>Reset your password</h2>
            <p className="page-sub">
              Requests are logged and an administrator is notified. For security the answer is the same
              whether or not the username exists.
            </p>

            {sent ? (
              <>
                <div className="badge badge-ok">Request recorded</div>
                <p className="small muted mt-2">
                  An administrator will reset the password and you will be asked to choose a new one at next sign-in.
                </p>
              </>
            ) : (
              <form onSubmit={submit}>
                <div className="field">
                  <label className="field-label" htmlFor="username">Username</label>
                  <input
                    id="username"
                    className="input"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    required
                  />
                </div>
                <button type="submit" className="btn btn-primary btn-block" disabled={busy || username.length < 3}>
                  {busy ? 'Sending…' : 'Request a reset'}
                </button>
              </form>
            )}

            <div className="mt-2">
              <Link to="/login" className="small muted">← Back to sign in</Link>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
