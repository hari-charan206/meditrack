export default function Badge({ value, children }) {
  const text = children ?? String(value ?? '');
  if (!text) return <span className="badge badge-neutral" />;

  const variant =
    value === 'active' || value === 'ok' || value === 'approved' || value === 'completed'
      ? 'badge-ok'
      : value === 'inactive' || value === 'rejected' || value === 'canceled' || value === 'partial'
      ? 'badge-danger'
      : value === 'pending' || value === 'draft' || value === 'suggested'
      ? 'badge-gold'
      : 'badge-neutral';

  return <span className={`badge ${variant}`}>{text}</span>;
}
