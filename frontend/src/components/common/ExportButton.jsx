import { useState } from 'react';
import { getAccessToken } from '../../api/apiClient.js';
import { useToast } from '../../context/ToastContext.jsx';

/** Downloads a CSV through the API so the export_rows limit is enforced server-side. */
export default function ExportButton({ path, label = 'Export CSV', filename }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function download() {
    setBusy(true);
    try {
      const response = await fetch(path, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${getAccessToken()}` },
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error?.message || 'Export failed');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename || 'meditrack-export.csv';
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success('Export downloaded');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className="btn btn-ghost" onClick={download} disabled={busy}>
      {busy ? 'Preparing…' : label}
    </button>
  );
}
