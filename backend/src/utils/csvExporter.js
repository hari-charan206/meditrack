/**
 * CSV export. The row ceiling is not a formatting concern: it is the user's
 * export_rows limit, resolved in the database by auth.fn_limit(). A limit of 0
 * means "no export", and the caller must refuse before streaming anything.
 */
export function toCsv(rows, columns) {
  const escape = (value) => {
    if (value === null || value === undefined) return '';
    const text = value instanceof Date ? value.toISOString() : String(value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };

  const header = columns.map((column) => escape(column.label || column.key)).join(',');
  const lines = rows.map((row) =>
    columns
      .map((column) => escape(typeof column.value === 'function' ? column.value(row) : row[column.key]))
      .join(','),
  );
  return `${[header, ...lines].join('\r\n')}\r\n`;
}

export function sendCsv(res, filename, csv) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  return res.send(csv);
}

export function clampRows(rows, limit) {
  if (limit === null || limit === undefined) return { rows, truncated: false };
  const ceiling = Number(limit);
  if (ceiling <= 0) {
    const error = new Error('Your role is not allowed to export data');
    error.status = 403;
    throw error;
  }
  return { rows: rows.slice(0, ceiling), truncated: rows.length > ceiling };
}
