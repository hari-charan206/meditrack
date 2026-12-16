import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.config.js';

export function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user.user_id,
      username: user.username,
      role: user.role_name,
      branchId: user.primary_branch_id,
    },
    env.jwt.secret,
    { expiresIn: env.jwt.accessTtl, issuer: 'meditrack' },
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.jwt.secret, { issuer: 'meditrack' });
}

/** Refresh tokens are opaque, 384-bit random values; only their hash is stored. */
export function createRefreshToken() {
  const token = crypto.randomBytes(env.jwt.refreshTokenBytes).toString('base64url');
  return { token, hash: hashToken(token) };
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function refreshExpiry() {
  return new Date(Date.now() + env.jwt.refreshDays * 24 * 60 * 60 * 1000);
}
