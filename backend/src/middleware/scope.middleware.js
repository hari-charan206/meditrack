import { query } from '../config/db.config.js';
import { fail } from '../utils/response.helper.js';

/**
 * Resolves which branch a request acts on and refuses one outside the user's
 * scope. The value is never taken from the body alone: it must be their own
 * branch, one of their assigned branches, or allowed because their scope is 'all'.
 */
export function resolveBranch(options = {}) {
  const { required = false } = options;

  return async (req, res, next) => {
    try {
      if (!req.user) return fail(res, 401, 'Authentication required');

      const requested =
        req.query.branchId || req.body?.branch_id || req.body?.branchId || req.headers['x-branch-id'];

      if (!requested) {
        if (req.user.branchId) {
          req.branchId = req.user.branchId;
          req.context.branchId = req.user.branchId;
          return next();
        }
        if (required) return fail(res, 400, 'A branch is required for this action');
        req.branchId = null;
        return next();
      }

      const branchId = Number(requested);
      if (!Number.isInteger(branchId) || branchId <= 0) {
        return fail(res, 400, 'Invalid branch');
      }

      let allowed = req.user.scope === 'all' || req.user.branchId === branchId;
      if (!allowed && req.user.scope === 'branches') {
        const { rows } = await query(
          'SELECT 1 FROM auth.user_branch_access WHERE user_id = $1 AND branch_id = $2',
          [req.user.userId, branchId],
        );
        allowed = rows.length > 0;
      }

      if (!allowed) return fail(res, 403, 'This branch is outside your data scope');

      req.branchId = branchId;
      req.context.branchId = branchId;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
