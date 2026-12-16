import { query } from '../config/db.config.js';
import { withTransaction } from '../config/db.config.js';
import { asyncHandler } from '../middleware/error.middleware.js';
import { ok, created, paginated, pagination } from '../utils/response.helper.js';
import { hashPassword } from '../utils/password.js';
import { requireReauth } from '../utils/reauth.js';
import { appConfig } from '../config/app.config.js';

export const list = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = pagination(req, appConfig);
  const search = req.query.search ? `%${req.query.search}%` : null;

  const { rows } = await query(
    `SELECT u.user_id, u.username, u.email, u.full_name, u.is_active, u.data_scope,
            u.primary_branch_id, u.last_login_at, u.must_change_password,
            r.name AS role_name, r.role_id, b.code AS branch_code
       FROM auth.users u
       JOIN auth.roles r ON r.role_id = u.role_id
       LEFT JOIN inventory.branches b ON b.branch_id = u.primary_branch_id
      WHERE ($1::text IS NULL OR u.username ILIKE $1 OR u.full_name ILIKE $1 OR u.email ILIKE $1)
      ORDER BY u.is_active DESC, u.full_name
      LIMIT $2 OFFSET $3`,
    [search, pageSize, offset],
  );
  const total = await query(
    `SELECT count(*) AS count FROM auth.users u
      WHERE ($1::text IS NULL OR u.username ILIKE $1 OR u.full_name ILIKE $1 OR u.email ILIKE $1)`,
    [search],
  );
  return paginated(res, rows, Number(total.rows[0].count), page, pageSize);
});

export const get = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT u.*, r.name AS role_name, b.code AS branch_code
       FROM auth.users u JOIN auth.roles r ON r.role_id = u.role_id
       LEFT JOIN inventory.branches b ON b.branch_id = u.primary_branch_id
      WHERE u.user_id = $1`,
    [req.params.id],
  );
  if (!rows[0]) return res.status(404).json({ ok: false, error: { message: 'User not found' } });
  delete rows[0].password_hash;
  return ok(res, rows[0]);
});

export const create = asyncHandler(async (req, res) => {
  const result = await withTransaction({ ...req.context }, async (client) => {
    const { rows } = await client.query(
      'SELECT auth.sp_manage_user($1, $2, NULL, $3, $4, $5, $6, $7, $8, $9, $10, $11) AS result',
      [
        req.user.userId,
        'create',
        req.body.username,
        req.body.email,
        req.body.full_name,
        hashPassword(req.body.password),
        Number(req.body.role_id),
        req.body.branch_id ? Number(req.body.branch_id) : null,
        req.body.scope || 'branch',
        req.body.reason || 'created through admin console',
        false,
      ],
    );
    return rows[0].result;
  });
  return created(res, result);
});

export const update = asyncHandler(async (req, res) => {
  await requireReauth(req.user.userId, req.body.adminPassword);
  const result = await withTransaction({ ...req.context }, async (client) => {
    const { rows } = await client.query(
      'SELECT auth.sp_manage_user($1, $2, $3, $4, $5, $6, NULL, $7, $8, $9, $10, true) AS result',
      [
        req.user.userId,
        req.body.action || 'update',
        req.params.id,
        req.body.username || null,
        req.body.email || null,
        req.body.full_name || null,
        req.body.role_id ? Number(req.body.role_id) : null,
        req.body.branch_id ? Number(req.body.branch_id) : null,
        req.body.scope || null,
        req.body.reason || 'updated through admin console',
      ],
    );
    return rows[0].result;
  });
  return ok(res, result);
});

export const deactivate = asyncHandler(async (req, res) => {
  await requireReauth(req.user.userId, req.body.adminPassword);
  const result = await withTransaction({ ...req.context }, async (client) => {
    const { rows } = await client.query(
      'SELECT auth.sp_manage_user($1, $2, $3, NULL, NULL, NULL, NULL, NULL, NULL, NULL, $4, true) AS result',
      [req.user.userId, 'deactivate', req.params.id, req.body.reason || 'deactivated'],
    );
    return rows[0].result;
  });
  return ok(res, result);
});

export const reactivate = asyncHandler(async (req, res) => {
  await requireReauth(req.user.userId, req.body.adminPassword);
  const result = await withTransaction({ ...req.context }, async (client) => {
    const { rows } = await client.query(
      'SELECT auth.sp_manage_user($1, $2, $3, NULL, NULL, NULL, NULL, NULL, NULL, NULL, $4, true) AS result',
      [req.user.userId, 'reactivate', req.params.id, req.body.reason || 'reactivated'],
    );
    return rows[0].result;
  });
  return ok(res, result);
});

export const resetPassword = asyncHandler(async (req, res) => {
  await requireReauth(req.user.userId, req.body.adminPassword);
  await withTransaction({ ...req.context }, async (client) => {
    await client.query(
      'UPDATE auth.users SET password_hash = $2, must_change_password = true WHERE user_id = $1',
      [req.params.id, hashPassword(req.body.newPassword)],
    );
    await client.query(
      `UPDATE auth.sessions SET revoked_at = now(), revoked_reason = 'password reset by admin'
        WHERE user_id = $1 AND revoked_at IS NULL`,
      [req.params.id],
    );
  });
  return ok(res, { reset: true });
});

export const branches = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT branch_id, code, name FROM inventory.branches WHERE is_active ORDER BY name');
  return ok(res, rows);
});
