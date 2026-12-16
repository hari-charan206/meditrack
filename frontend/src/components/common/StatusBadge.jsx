const TONES = {
  ok: ['active', 'paid', 'completed', 'approved', 'verified', 'received', 'dispensed', 'grant', 'show', 'A'],
  warn: ['pending', 'partially_received', 'in_transit', 'pending_approval', 'quarantine', 'partial', 'd90', 'd60', 'mask'],
  danger: ['expired', 'rejected', 'cancelled', 'written_off', 'failed', 'contraindicated', 'major', 'critical', 'unpaid', 'void', 'deny', 'X'],
  info: ['draft', 'counting', 'open', 'moderate', 'minor', 'info', 'acknowledged', 'd30'],
  gold: ['Admin', 'H', 'H1'],
};

function toneFor(value) {
  const text = String(value ?? '').toLowerCase();
  for (const [tone, values] of Object.entries(TONES)) {
    if (values.some((candidate) => String(candidate).toLowerCase() === text)) return tone;
  }
  return 'neutral';
}

const LABELS = {
  partically_received: 'partially received',
  pending_approval: 'awaiting approval',
  partially_returned: 'partly returned',
  written_off: 'written off',
  in_transit: 'in transit',
  d30: '≤ 30 days',
  d60: '≤ 60 days',
  d90: '≤ 90 days',
};

export default function StatusBadge({ value, label }) {
  const tone = toneFor(value);
  const text = label || LABELS[value] || String(value ?? '').replace(/_/g, ' ');
  return <span className={`badge badge-${tone === 'neutral' ? 'neutral' : tone}`}>{text}</span>;
}
