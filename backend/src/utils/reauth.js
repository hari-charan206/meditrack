import { query } from '../config/db.config.js';
import { verifyScrypt, isLegacyBcrypt } from './password.js';

/**
 * Sensitive admin actions (granting permissions, deactivating users, restoring a
 * backup) require the admin to re-enter their password. A stolen open session is
 * therefore not enough to change who can do what.
 */
export async function requireReauth(userId, password) {
  if (!password) {
    throw Object.assign(new Error('Re-enter your password to confirm this change'), {
      status: 403,
      code: 'REAUTH_REQUIRED',
    });
  }

  const { rows } = await query('SELECT password_hash FROM auth.users WHERE user_id = $1', [userId]);
  const hash = rows[0]?.password_hash;
  if (!hash) throw Object.assign(new Error('Account not found'), { status: 404 });

  const valid = isLegacyBcrypt(hash)
    ? (await query('SELECT crypt($1, $2) = $2 AS ok', [password, hash])).rows[0]?.ok === true
    : verifyScrypt(password, hash);

  if (!valid) throw Object.assign(new Error('Password confirmation failed'), { status: 403 });
  return true;
}
