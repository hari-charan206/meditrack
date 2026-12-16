import { query, withTransaction } from '../config/db.config.js';

export async function effectivePermissions(userId) {
  const { rows } = await query(
    `SELECT resource, action, allowed, source FROM auth.v_effective_permissions
      WHERE user_id = $1 ORDER BY resource, action`,
    [userId],
  );
  return rows;
}

export async function permissionCatalogue() {
  const { rows } = await query(
    'SELECT permission_id, resource, action, label FROM auth.permissions ORDER BY resource, action',
  );
  return rows;
}

export async function grant({ context, targetUserId, resource, action, effect, reason, endsAt, reauth }) {
  return withTransaction(context, async (client) => {
    const { rows } = await client.query(
      'SELECT auth.sp_grant_permission($1, $2, $3, $4, $5, $6, $7, $8) AS result',
      [context.userId, targetUserId, resource, action, effect || 'grant', reason, endsAt || null, Boolean(reauth)],
    );
    return rows[0].result;
  });
}

export async function revoke({ context, targetUserId, permissionId, overrideId, reason, reauth }) {
  return withTransaction(context, async (client) => {
    const { rows } = await client.query(
      'SELECT auth.sp_revoke_permission($1, $2, $3, $4, $5, $6) AS result',
      [context.userId, targetUserId, permissionId || null, overrideId || null, reason, Boolean(reauth)],
    );
    return rows[0].result;
  });
}

export async function revokeAll({ context, targetUserId, reason, reauth }) {
  return withTransaction(context, async (client) => {
    const { rows } = await client.query('SELECT auth.sp_revoke_all($1, $2, $3, $4) AS result', [
      context.userId,
      targetUserId,
      reason,
      Boolean(reauth),
    ]);
    return rows[0].result;
  });
}

export async function setLimit({ userId, limitKey, maxValue, mode, actor }) {
  return withTransaction({ userId: actor, branchId: null }, async (client) => {
    await client.query('SELECT auth.fn_require_permission($1, $2, NULL, $3)', ['permissions', 'edit', actor]);
    const { rows } = await client.query(
      `INSERT INTO auth.access_limits (user_id, role_id, limit_key, max_value, mode)
       VALUES ($1, NULL, $2, $3, $4)
       ON CONFLICT (user_id, limit_key) WHERE user_id IS NOT NULL
       DO UPDATE SET max_value = EXCLUDED.max_value, mode = EXCLUDED.mode, updated_at = now()
       RETURNING limit_id, limit_key, max_value, mode`,
      [userId, limitKey, maxValue, mode || 'block'],
    );
    await client.query(
      `INSERT INTO audit.permission_change_log (target_user_id, actor_id, change_type, resource, new_value, reason)
       VALUES ($1, $2, 'limit_change', 'permissions', $3, 'limit updated')`,
      [userId, actor, JSON.stringify({ limitKey, maxValue, mode })],
    );
    return rows[0];
  });
}

export async function setFieldVisibility({ roleId, userId, fieldKey, mode, actor }) {
  if (!roleId && !userId) throw Object.assign(new Error('Choose a role or a user'), { status: 400 });
  const { rows } = await query(
    `INSERT INTO auth.field_visibility (role_id, user_id, field_key, mode)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT ${roleId ? '(role_id, field_key) WHERE role_id IS NOT NULL' : '(user_id, field_key) WHERE user_id IS NOT NULL'}
     DO UPDATE SET mode = EXCLUDED.mode, updated_at = now()
     RETURNING visibility_id, field_key, mode`,
    [roleId || null, userId || null, fieldKey, mode],
  );
  return { ...rows[0], actor };
}

export async function overrideList(userId) {
  const { rows } = await query(
    `SELECT o.override_id, o.effect, o.reason, o.starts_at, o.ends_at, o.created_at,
            p.resource, p.action
       FROM auth.user_permission_overrides o
       JOIN auth.permissions p ON p.permission_id = o.permission_id
      WHERE o.user_id = $1
      ORDER BY o.created_at DESC`,
    [userId],
  );
  return rows;
}
