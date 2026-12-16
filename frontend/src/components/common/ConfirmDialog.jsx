import { useState } from 'react';
import Modal from './Modal.jsx';

/**
 * Risky actions (write-offs, revokes, deactivations) ask for confirmation and,
 * where the database requires it, the admin's password again.
 */
export default function ConfirmDialog({
  open,
  title = 'Are you sure?',
  message,
  confirmLabel = 'Confirm',
  tone = 'danger',
  requirePassword = false,
  onConfirm,
  onClose,
}) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm(requirePassword ? password : undefined);
      setPassword('');
      onClose();
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
            onClick={submit}
            disabled={busy || (requirePassword && password.length < 8)}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </>
      }
    >
      <p className="small" style={{ color: 'var(--mist)' }}>{message}</p>
      {requirePassword && (
        <div className="field mt-2">
          <label className="field-label" htmlFor="reauth">Your password</label>
          <input
            id="reauth"
            className="input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Re-enter to confirm"
          />
        </div>
      )}
      {error && <div className="small" style={{ color: 'var(--danger)' }}>{error}</div>}
    </Modal>
  );
}
