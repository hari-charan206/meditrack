import { query } from '../config/db.config.js';
import { isKnownPermission } from '../config/permissions.config.js';
import { fail } from '../utils/response.helper.js';

/**
 * The gate. It asks auth.fn_has_permission() — the same function the RLS
 * policies and stored procedures use — so hiding a button in the UI is never the
 * only protection. A 403 explains which layer refused.
 */
export function requirePermission(resource, action) {
  if (!isKnownPermission(resource, action)) {
    throw new Error(`Unknown permission requested by a route: ${action} ${resource}`);
  }

  return async (req, res, next) => {
    try {
      if (!req.user) return fail(res, 401, 'Authentication required');

      const branchId = req.branchId ?? req.user.branchId ?? null;
      const { rows } = await query(
        'SELECT auth.fn_has_permission($1, $2, $3, $4) AS allowed',
        [req.user.userId, resource, action, branchId],
      );

      if (!rows[0]?.allowed) {
        const explain = await query(
          `SELECT source FROM auth.v_effective_permissions
            WHERE user_id = $1 AND resource = $2 AND action = $3`,
          [req.user.userId, resource, action],
        );
        return fail(res, 403, `You do not have permission to ${action} ${resource.replace(/_/g, ' ')}`, {
          resource,
          action,
          reason: explain.rows[0]?.source || 'not granted',
        });
      }

      return next();
    } catch (error) {
      return next(error);
    }
  };
}
