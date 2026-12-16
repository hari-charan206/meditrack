import { query, withTransaction } from '../config/db.config.js';
import { asyncHandler } from '../middleware/error.middleware.js';
import { ok } from '../utils/response.helper.js';
import { requireReauth } from '../utils/reauth.js';

export const list = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT r.*, (SELECT count(*) FROM auth.users u WHERE u.role_id = r.role_id) AS user_count,
            (SELECT count(*) FROM auth.role_permissions rp WHERE rp.role_id = r.role_id) AS permission_count
       FROM auth.roles r ORDER BY r.is_system DESC, r.name`,
  );
  return ok(res, rows);
});

export const get = asyncHandler(async (req, res) => {
  const role = await query('SELECT * FROM auth.roles WHERE role_id = $1', [req.params.id]);
  if (!role.rows[0]) return res.status(404).json({ ok: false, error: { message: 'Role not found' } });

  const permissions = await query(
    `SELECT p.permission_id, p.resource, p.action, (rp.role_id IS NOT NULL) AS granted
       FROM auth.permissions p
       LEFT JOIN auth.role_permissions rp ON rp.permission_id = p.permission_id AND rp.role_id = $1
      ORDER BY p.resource, p.action`,
    [req.params.id],
  );
  const limits = await query('SELECT limit_key, max_value, mode FROM auth.access_limits WHERE role_id = $1', [
    req.params.id,
  ]);
  return ok(res, { ...role.rows[0], permissions: permissions.rows, limits: limits.rows });
});

export const create = asyncHandler(async (req, res) => {
  await requireReauth(req.user.userId, req.body.adminPassword);
  const { rows } = await query(
    'INSERT INTO auth.roles (name, description, is_system) VALUES ($1, $2, false) RETURNING role_id, name',
    [req.body.name, req.body.description || null],
  );
  return ok(res, rows[0]);
});

export const update = asyncHandler(async (req, res) => {
  await requireReauth(req.user.userId, req.body.adminPassword);
  const { rows } = await query(
    `UPDATE auth.roles SET name = coalesce($2, name), description = coalesce($3, description)
      WHERE role_id = $1 RETURNING role_id, name`,
    [req.params.id, req.body.name || null, req.body.description ?? null],
  );
  return ok(res, rows[0]);
});

/** Replace the role's permission set in one transaction, preserving the audit trail. */
export const setPermissions = asyncHandler(async (req, res) => {
  await requireReauth(req.user.userId, req.body.adminPassword);
  const permissionIds = Array.isArray(req.body.permission_ids) ? req.body.permission_ids.map(Number) : null;
  if (!permissionIds) return res.status(400).json({ ok: false, error: { message: 'permission_ids is required' } });

  const result = await withTransaction({ ...req.context }, async (client) => {
    await client.query('SELECT auth.fn_require_permission($1, $2, NULL, $3)', [
      'permissions',
      'edit',
      req.user.userId,
    ]);
    await client.query('DELETE FROM auth.role_permissions WHERE role_id = $1', [req.params.id]);
    if (permissionIds.length > 0) {
      await client.query(
        `INSERT INTO auth.role_permissions (role_id, permission_id, granted_by)
         SELECT $1, unnest($2::bigint[]), $3`,
        [req.params.id, permissionIds, req.user.userId],
      );
    }
    const count = await client.query(
      'SELECT count(*) AS count FROM auth.role_permissions WHERE role_id = $1',
      [req.params.id],
    );
    return { role_id: Number(req.params.id), permissions: Number(count.rows[0].count) };
  });
  return ok(res, result);
});

export const clone = asyncHandler(async (req, res) => {
  await requireReauth(req.user.userId, req.body.adminPassword);
  const result = await withTransaction({ ...req.context }, async (client) => {
    const role = await client.query(
      `INSERT INTO auth.roles (name, description, is_system)
       VALUES ($1, $2, false) RETURNING role_id, name`,
      [req.body.name, req.body.description || 'Cloned role'],
    );
    await client.query(
      `INSERT INTO auth.role_permissions (role_id, permission_id, granted_by)
       SELECT $1, rp.permission_id, $3 FROM auth.role_permissions rp WHERE rp.role_id = $2`,
      [role.rows[0].role_id, req.params.id, req.user.userId],
    );
    await client.query(
      `INSERT INTO auth.access_limits (role_id, limit_key, max_value, mode)
       SELECT $1, limit_key, max_value, mode FROM auth.access_limits WHERE role_id = $2`,
      [role.rows[0].role_id, req.params.id],
    );
    return role.rows[0];
  });
  return ok(res, result);
});
