export default function SelectInput({ label, name, value, options = [], onChange, disabled }) {
  return (
    <div className="control-row">
      <span className="control-label">{label}</span>
      {options.length === 0 ? (
        <span className="muted control-options">No options available</span>
      ) : (
        <select
          className="select"
          name={name}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value || null)}
          disabled={disabled}
        >
          <option value="">Any…</option>
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
