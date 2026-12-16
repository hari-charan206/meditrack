export default function SearchBar({ value, onChange, placeholder = 'Search…', onSubmit, autoFocus }) {
  return (
    <form
      className="row"
      style={{ gap: 8 }}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit?.(value);
      }}
    >
      <div style={{ position: 'relative', flex: '1 1 240px', minWidth: 180 }}>
        <input
          className="input"
          style={{ paddingLeft: 36 }}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          autoFocus={autoFocus}
          aria-label={placeholder}
        />
        <span
          aria-hidden="true"
          style={{ position: 'absolute', left: 13, top: 11, color: 'var(--dim)', fontSize: 14 }}
        >
          ⌕
        </span>
      </div>
      {onSubmit && (
        <button type="submit" className="btn btn-ghost">
          Search
        </button>
      )}
    </form>
  );
}
