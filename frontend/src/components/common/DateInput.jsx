import { useRef } from 'react';

/**
 * Date field that always offers a calendar. Native <input type="date"> already
 * has a picker in Chromium, but the indicator is easy to miss (and Firefox shows
 * a plain text box), so the visible button calls showPicker() explicitly.
 */
export default function DateInput({ value, onChange, min, max, required, className = 'input', id }) {
  const ref = useRef(null);

  function openCalendar() {
    const node = ref.current;
    if (!node) return;
    if (typeof node.showPicker === 'function') {
      try {
        node.showPicker();
        return;
      } catch {
        /* browser refused the programmatic picker — focus falls back below */
      }
    }
    node.focus();
  }

  return (
    <div className="date-input">
      <input
        id={id}
        ref={ref}
        className={className}
        type="date"
        value={value || ''}
        min={min}
        max={max}
        required={required}
        onClick={openCalendar}
        onChange={(event) => onChange(event.target.value)}
      />
      <button type="button" className="date-input-trigger" onClick={openCalendar} aria-label="Open calendar" title="Open calendar">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M8 3v4M16 3v4M3 10h18" />
        </svg>
      </button>
    </div>
  );
}
