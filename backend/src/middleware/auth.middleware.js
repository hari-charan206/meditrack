import { query } from '../config/db.config.js';
import { verifyAccessToken } from '../utils/jwt.helper.js';
import { fail } from '../utils/response.helper.js';

/**
 * Verifies the access token and loads the account from the database on every
 * request. A token is not trusted for identity beyond its subject: the role,
 * branch, scope and active flag always come from the current row, so a
 * deactivation or role change takes effect on the very next call.
 */
export async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return fail(res, 401, 'Authentication required');

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch (error) {
      const expired = error.name === 'TokenExpiredError';
      return fail(res, 401, expired ? 'Session expired, please sign in again' : 'Invalid token');
    }

    const { rows } = await query(
      `SELECT u.user_id, u.username, u.full_name, u.email, u.is_active, u.primary_branch_id,
              u.data_scope, u.must_change_password, r.role_id, r.name AS role_name
         FROM auth.users u
         JOIN auth.roles r ON r.role_id = u.role_id
        WHERE u.user_id = $1`,
      [payload.sub],
    );

    const user = rows[0];
    if (!user || !user.is_active) return fail(res, 401, 'Account is not active');

    req.user = {
      userId: user.user_id,
      username: user.username,
      fullName: user.full_name,
      email: user.email,
      roleId: user.role_id,
      roleName: user.role_name,
      branchId: user.primary_branch_id,
      scope: user.data_scope,
      mustChangePassword: user.must_change_password,
    };
    req.branchId = user.primary_branch_id;
    req.context = {
      userId: user.user_id,
      branchId: user.primary_branch_id,
      requestId: req.id,
      ip: req.ip,
    };
    return next();
  } catch (error) {
    return next(error);
  }
}

/** Endpoints that must work before a password change is completed. */
export function allowPendingPasswordChange(req, res, next) {
  req.allowPendingPasswordChange = true;
  next();
}
