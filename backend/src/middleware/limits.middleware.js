import { query } from '../config/db.config.js';
import { appConfig } from '../config/app.config.js';

/**
 * Loads the caller's numeric ceilings once per request so a controller can show
 * a warning before the user fills in a 30% discount, and so exports can be
 * refused before any row is read. The authoritative check still happens inside
 * auth.fn_check_limit() during the transaction.
 */
export async function loadLimits(req, res, next) {
  try {
    if (!req.user) return next();

    const { rows } = await query(
      `SELECT lk.limit_key, l.max_value, l.mode
         FROM (SELECT unnest($2::text[]) AS limit_key) lk
         CROSS JOIN LATERAL auth.fn_limit($1, lk.limit_key) l`,
      [req.user.userId, appConfig.limits],
    );

    req.limits = Object.fromEntries(
      rows.map((row) => [row.limit_key, { max: Number(row.max_value), mode: row.mode }]),
    );
    return next();
  } catch (error) {
    return next(error);
  }
}

export function limitOf(req, key) {
  return req.limits?.[key] ?? { max: null, mode: 'block' };
}
