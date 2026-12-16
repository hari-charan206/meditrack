/**
 * Colour-coded expiry indicator. The bucket and the day count come from the
 * database view, so the UI cannot disagree with the alert engine.
 */
export default function ExpiryBadge({ bucket, days }) {
  const map = {
    expired: { cls: 'badge-danger', text: 'Expired' },
    d30: { cls: 'badge-danger', text: '≤ 30 days' },
    d60: { cls: 'badge-warn', text: '≤ 60 days' },
    d90: { cls: 'badge-warn', text: '≤ 90 days' },
    safe: { cls: 'badge-ok', text: 'Safe' },
  };
  const entry = map[bucket] || map.safe;
  const detail = typeof days === 'number' ? (days < 0 ? `${Math.abs(days)}d ago` : `${days}d`) : null;

  return (
    <span className={`badge ${entry.cls}`} title={detail ? `${entry.text} · ${detail}` : entry.text}>
      {entry.text}
      {detail && <span style={{ opacity: 0.7 }}>· {detail}</span>}
    </span>
  );
}
