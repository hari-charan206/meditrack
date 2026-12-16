import { useId } from 'react';

export default function DateRange({ label, type = 'date', value, onChange, hint }) {
  const id = useId();
  const [from, to] = (value || '').split('~').map((s) => s.trim());

  const isMonth = type === 'month';

  const formatValue = (date) => {
    if (!date) return '';
    if (isMonth) {
      const d = new Date(date);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      return `${y}-${m}`;
    }
    return new Date(date).toISOString().split('T')[0];
  };

  const parseValue = (raw) => {
    if (!raw) return '';
    const d = new Date(raw);
    if (isNaN(d.getTime())) return '';
    return isMonth
      ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      : d.toISOString().split('T')[0];
  };

  const compose = () => {
    const f = formatValue(from);
    const t = formatValue(to);
    if (!f && !t) return '';
    if (!t) return f;
    if (f <= t) return `${f}~${t}`;
    return `${t}~${f}`;
  };

  const update = (which, raw) => {
    if (which === 'from') onChange(`${raw}~${to || ''}`);
    else onChange(`${from || ''}~${raw}`);
  };

  const placeholder = isMonth ? 'YYYY-MM' : 'YYYY-MM-DD';

  return (
    <div className="date-range">
      <span className="control-label">{label}</span>
      <div className="date-range-inputs">
        <input
          type={isMonth ? 'month' : 'date'}
          className="input date-input"
          id={`${id}-from`}
          value={from || ''}
          onChange={(e) => update('from', e.target.value)}
          min="2000-01"
          max={isMonth ? '' : new Date().toISOString().split('T')[0]}
        />
        <span className="date-range-sep">to</span>
        <input
          type={isMonth ? 'month' : 'date'}
          className="input date-input"
          id={`${id}-to`}
          value={to || ''}
          onChange={(e) => update('to', e.target.value)}
          min={from || '2000-01'}
          max={isMonth ? '' : new Date().toISOString().split('T')[0]}
        />
      </div>
      {hint && <span className="control-hint">{hint}</span>}
    </div>
  );
}
