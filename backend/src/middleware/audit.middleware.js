import crypto from 'node:crypto';
import { query } from '../config/db.config.js';
import { logger } from '../utils/logger.js';

/**
 * Gives every request an id and records the actor once the user is known, so
 * database triggers can name the operator even for rows written deep inside a
 * procedure (auth.current_request_id() -> auth.session_actors).
 */
export function requestContext(req, res, next) {
  req.id = req.headers['x-request-id'] || crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  req.startedAt = Date.now();
  req.context = { requestId: req.id, ip: req.ip, userId: null, branchId: null };
  next();
}

export async function recordActor(req, res, next) {
  if (!req.user) return next();
  try {
    await query(
      `INSERT INTO auth.session_actors (request_id, user_id, ip)
       VALUES ($1, $2, $3)
       ON CONFLICT (request_id) DO UPDATE SET user_id = EXCLUDED.user_id`,
      [req.id, req.user.userId, req.ip],
    );
  } catch (error) {
    // Never fail a business request because the audit breadcrumb failed.
    logger.warn('Could not record request actor', { message: error.message });
  }
  return next();
}

export function requestLogger(req, res, next) {
  res.on('finish', () => {
    const ms = Date.now() - req.startedAt;
    const line = `${req.method} ${req.originalUrl} ${res.statusCode} ${ms}ms user=${req.user?.username || '-'}`;
    if (res.statusCode >= 500) logger.error(line, { requestId: req.id });
    else if (res.statusCode >= 400) logger.warn(line, { requestId: req.id });
    else logger.info(line, { requestId: req.id });
  });
  next();
}
