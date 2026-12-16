export function ok(res, data, meta) {
  return res.json({ ok: true, data, ...(meta ? { meta } : {}) });
}

export function created(res, data, meta) {
  return res.status(201).json({ ok: true, data, ...(meta ? { meta } : {}) });
}

export function pending(res, approval) {
  return res.status(202).json({
    ok: true,
    data: approval,
    meta: { pendingApproval: true },
  });
}

export function paginated(res, rows, total, page, pageSize) {
  return res.json({
    ok: true,
    data: rows,
    meta: { total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) },
  });
}

export function fail(res, status, message, details) {
  return res.status(status).json({
    ok: false,
    error: { message, ...(details ? { details } : {}) },
  });
}

/** Parses ?page & ?pageSize with the configured ceiling. */
export function pagination(req, defaults) {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(
    defaults.maxPageSize,
    Math.max(1, Number(req.query.pageSize) || defaults.defaultPageSize),
  );
  return { page, pageSize, offset: (page - 1) * pageSize };
}
