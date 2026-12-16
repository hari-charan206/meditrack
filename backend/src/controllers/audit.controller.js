import { query } from '../config/db.config.js';
import { asyncHandler } from '../middleware/error.middleware.js';
import { ok, paginated, pagination } from '../utils/response.helper.js';
import { appConfig } from '../config/app.config.js';

export const auditLog = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = pagination(req, appConfig);
  const { rows } = await query(
    `SELECT log_id, changed_at, table_name, record_pk, action, changed_by, changed_by_name,
            branch_id, request_id, old_values, new_values
       FROM audit.audit_log
      WHERE ($1::text IS NULL OR table_name = $1)
        AND ($2::date IS NULL OR changed_at >= $2::date)
        AND ($3::date IS NULL OR changed_at < ($3::date + 1))
        AND ($4::text IS NULL OR changed_by_name ILIKE '%' || $4 || '%' OR table_name ILIKE '%' || $4 || '%')
      ORDER BY changed_at DESC
      LIMIT $5 OFFSET $6`,
    [
      req.query.table || null,
      req.query.from || null,
      req.query.to || null,
      req.query.search || null,
      pageSize,
      offset,
    ],
  );
  const total = await query('SELECT count(*) AS count FROM audit.audit_log');
  return paginated(res, rows, Number(total.rows[0].count), page, pageSize);
});

export const permissionChanges = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT l.*, t.username AS target_username, a.username AS actor_username
       FROM audit.permission_change_log l
       LEFT JOIN auth.users t ON t.user_id = l.target_user_id
       LEFT JOIN auth.users a ON a.user_id = l.actor_id
      ORDER BY l.created_at DESC LIMIT 200`,
  );
  return ok(res, rows);
});

export const logins = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT login_id, username, success, failure_reason, ip, created_at
       FROM audit.login_history ORDER BY created_at DESC LIMIT 200`,
  );
  return ok(res, rows);
});

export const stats = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT
       (SELECT count(*) FROM audit.audit_log WHERE changed_at >= CURRENT_DATE) AS changes_today,
       (SELECT count(*) FROM audit.login_history WHERE created_at >= CURRENT_DATE AND NOT success) AS failed_logins_today,
       (SELECT count(*) FROM audit.approval_requests WHERE status = 'pending') AS pending_approvals,
       (SELECT count(*) FROM auth.sessions WHERE revoked_at IS NULL AND expires_at > now()) AS active_sessions`,
  );
  return ok(res, rows[0]);
});
