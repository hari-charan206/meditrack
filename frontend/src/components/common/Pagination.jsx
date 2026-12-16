export default function Pagination({ page, pages, total, onChange }) {
  if (!total || pages <= 1) return null;

  return (
    <div className="row-between mt-2" style={{ fontSize: '0.78rem' }}>
      <span className="muted">
        {total} record{total === 1 ? '' : 's'} · page {page} of {pages}
      </span>
      <div className="row" style={{ gap: 6 }}>
        <button type="button" className="btn btn-sm btn-ghost" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          Previous
        </button>
        <button type="button" className="btn btn-sm btn-ghost" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}
