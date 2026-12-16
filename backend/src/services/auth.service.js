import { query, withTransaction } from '../config/db.config.js';
import { env } from '../config/env.config.js';
import { hashPassword, verifyScrypt, isLegacyBcrypt } from '../utils/password.js';
import { signAccessToken, createRefreshToken, hashToken, refreshExpiry } from '../utils/jwt.helper.js';

const PUBLIC_USER = `u.user_id, u.username, u.email, u.full_name, u.primary_branch_id,
                     u.data_scope, u.is_active, u.must_change_password, r.name AS role_name,
                     r.role_id, u.last_login_at`;

async function recordLogin({ userId, username, success, reason, ip, userAgent }) {
  await query(
    `INSERT INTO audit.login_history (user_id, username, success, failure_reason, ip, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, username, success, reason || null, ip, userAgent || null],
  );
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

export async function login({ username, password, ip, userAgent }) {
  const { rows } = await query(
    `SELECT u.*, r.name AS role_name FROM auth.users u
       JOIN auth.roles r ON r.role_id = u.role_id
      WHERE lower(u.username) = lower($1)`,
    [username],
  );
  const user = rows[0];

  if (!user) {
    await recordLogin({ username, success: false, reason: 'unknown user', ip, userAgent });
    throw httpError(401, 'Incorrect username or password');
  }

  if (!user.is_active) {
    await recordLogin({ userId: user.user_id, username, success: false, reason: 'inactive', ip, userAgent });
    throw httpError(403, 'This account is deactivated. Contact an administrator.');
  }

  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    await recordLogin({ userId: user.user_id, username, success: false, reason: 'locked', ip, userAgent });
    throw httpError(423, 'Account temporarily locked after repeated failed sign-ins');
  }

  let valid = false;
  if (isLegacyBcrypt(user.password_hash)) {
    const result = await query('SELECT crypt($1, $2) = $2 AS ok', [password, user.password_hash]);
    valid = result.rows[0]?.ok === true;
  } else {
    valid = verifyScrypt(password, user.password_hash);
  }

  if (!valid) {
    const attempts = user.failed_login_attempts + 1;
    const lockedUntil =
      attempts >= env.app.lockoutAttempts
        ? new Date(Date.now() + env.app.lockoutMinutes * 60_000)
        : null;

    await query(
      `UPDATE auth.users
          SET failed_login_attempts = $2, locked_until = $3
        WHERE user_id = $1`,
      [user.user_id, attempts, lockedUntil],
    );
    await recordLogin({ userId: user.user_id, username, success: false, reason: 'bad password', ip, userAgent });
    throw httpError(401, 'Incorrect username or password');
  }

  const { token: refreshToken, hash } = createRefreshToken();
  await query(
    `INSERT INTO auth.sessions (user_id, token_hash, expires_at, ip, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [user.user_id, hash, refreshExpiry(), ip, userAgent || null],
  );
  await query(
    `UPDATE auth.users SET last_login_at = now(), failed_login_attempts = 0, locked_until = NULL
      WHERE user_id = $1`,
    [user.user_id],
  );
  await recordLogin({ userId: user.user_id, username, success: true, ip, userAgent });

  return {
    accessToken: signAccessToken(user),
    refreshToken,
    expiresIn: env.jwt.accessTtl,
    user: {
      userId: user.user_id,
      username: user.username,
      email: user.email,
      fullName: user.full_name,
      roleId: user.role_id,
      roleName: user.role_name,
      branchId: user.primary_branch_id,
      scope: user.data_scope,
      mustChangePassword: user.must_change_password,
    },
  };
}

export async function refreshSession({ refreshToken, ip, userAgent }) {
  if (!refreshToken) throw httpError(401, 'No refresh token');

  const { rows } = await query(
    `SELECT s.session_id, s.user_id, s.expires_at, s.revoked_at,
            u.username, u.is_active, u.primary_branch_id, r.name AS role_name, r.role_id
       FROM auth.sessions s
       JOIN auth.users u ON u.user_id = s.user_id
       JOIN auth.roles r ON r.role_id = u.role_id
      WHERE s.token_hash = $1`,
    [hashToken(refreshToken)],
  );
  const session = rows[0];

  if (!session || session.revoked_at || new Date(session.expires_at) < new Date() || !session.is_active) {
    throw httpError(401, 'Session expired, please sign in again');
  }

  // Rotate: the old token is retired the moment a new one is issued.
  const next = createRefreshToken();
  await query('UPDATE auth.sessions SET revoked_at = now(), revoked_reason = $2 WHERE session_id = $1', [
    session.session_id,
    'rotated',
  ]);
  await query(
    `INSERT INTO auth.sessions (user_id, token_hash, expires_at, ip, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [session.user_id, next.hash, refreshExpiry(), ip, userAgent || null],
  );

  return {
    accessToken: signAccessToken({ ...session, user_id: session.user_id }),
    refreshToken: next.token,
    expiresIn: env.jwt.accessTtl,
  };
}

export async function logout({ refreshToken, userId, reason = 'signed out' }) {
  if (refreshToken) {
    await query(
      'UPDATE auth.sessions SET revoked_at = now(), revoked_reason = $2 WHERE token_hash = $1 AND revoked_at IS NULL',
      [hashToken(refreshToken), reason],
    );
  } else if (userId) {
    await query('UPDATE auth.sessions SET revoked_at = now(), revoked_reason = $2 WHERE user_id = $1 AND revoked_at IS NULL', [
      userId,
      reason,
    ]);
  }
  return { signedOut: true };
}

export async function me(userId) {
  const { rows } = await query(
    `SELECT ${PUBLIC_USER} FROM auth.users u JOIN auth.roles r ON r.role_id = u.role_id
      WHERE u.user_id = $1`,
    [userId],
  );
  if (!rows[0]) throw httpError(404, 'User not found');

  const permissions = await query(
    `SELECT resource, action FROM auth.v_effective_permissions
      WHERE user_id = $1 AND allowed ORDER BY resource, action`,
    [userId],
  );
  const limits = await query(
    `SELECT limit_key, max_value, mode FROM auth.access_limits
      WHERE user_id = $1 OR role_id = (SELECT role_id FROM auth.users WHERE user_id = $1)`,
    [userId],
  );
  const fields = await query('SELECT field_key, mode FROM auth.field_visibility WHERE user_id = $1', [userId]);

  return {
    ...rows[0],
    permissions: permissions.rows,
    limits: Object.fromEntries(limits.rows.map((r) => [r.limit_key, { max: Number(r.max_value), mode: r.mode }])),
    fieldVisibility: Object.fromEntries(fields.rows.map((r) => [r.field_key, r.mode])),
  };
}

export async function changePassword({ userId, currentPassword, newPassword, requestId }) {
  const { rows } = await query('SELECT password_hash FROM auth.users WHERE user_id = $1', [userId]);
  if (!rows[0]) throw httpError(404, 'User not found');

  const hash = rows[0].password_hash;
  const valid = isLegacyBcrypt(hash)
    ? (await query('SELECT crypt($1, $2) = $2 AS ok', [currentPassword, hash])).rows[0]?.ok === true
    : verifyScrypt(currentPassword, hash);

  if (!valid) throw httpError(401, 'Current password is incorrect');

  return withTransaction({ userId, requestId, branchId: null }, async (client) => {
    await client.query(
      'UPDATE auth.users SET password_hash = $2, must_change_password = false WHERE user_id = $1',
      [userId, hashPassword(newPassword)],
    );
    await client.query(
      `UPDATE auth.sessions SET revoked_at = now(), revoked_reason = 'password changed'
        WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId],
    );
    return { changed: true };
  });
}

export async function forgotPasswordRequest({ username, ip }) {
  // Always answers the same way: revealing whether a username exists is an
  // account-enumeration leak.
  const { rows } = await query('SELECT user_id, email FROM auth.users WHERE lower(username) = lower($1)', [
    username,
  ]);
  if (rows[0]) {
    await query(
      `INSERT INTO inventory.notification_queue (channel, recipient, subject, body)
       VALUES ('email', $1, 'MediTrack password reset', 'An administrator has been asked to reset your password.')`,
      [rows[0].email],
    );
  }
  await recordLogin({ username, success: false, reason: 'password reset requested', ip });
  return { requested: true };
}
