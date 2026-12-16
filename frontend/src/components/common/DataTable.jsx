export default function DataTable({ columns, rows, loading, empty = 'Nothing to show yet', rowKey, compact }) {
  if (loading) {
    return (
      <div className="empty-state">
        <span className="muted">Loading…</span>
      </div>
    );
  }

  if (!rows || rows.length === 0) {
    return <div className="empty-state">{empty}</div>;
  }

  return (
    <div className="table-wrap">
      <table className={`table${compact ? ' table-compact' : ''}`}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} style={column.align ? { textAlign: column.align } : undefined}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={rowKey ? row[rowKey] : index}>
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={[column.align === 'right' ? 'num' : '', column.className || ''].join(' ').trim()}
                >
                  {column.render ? column.render(row) : row[column.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
