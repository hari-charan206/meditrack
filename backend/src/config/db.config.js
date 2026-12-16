import pg from 'pg';
import { env } from './env.config.js';

const { Pool } = pg;

// Bigint columns (ids, counts) come back as strings by default; the API treats
// them as numbers, and every id in MediTrack fits safely in a JS number.
pg.types.setTypeParser(20, (value) => Number(value));
pg.types.setTypeParser(1700, (value) => (value === null ? null : Number(value)));

export const pool = new Pool(env.db);

pool.on('error', (error) => {
  console.error('[db] idle client error', error.message);
});

/**
 * Runs `fn` inside one transaction with the request's identity installed as
 * transaction-local settings. The permission resolver, RLS policies and audit
 * triggers all read these, so they must be set on the same connection and in the
 * same transaction as the queries they protect — never on the pool.
 */
export async function withTransaction(context, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.user_id', $1, true)", [context.userId || '']);
    await client.query("SELECT set_config('app.branch_id', $1, true)", [
      context.branchId ? String(context.branchId) : '',
    ]);
    await client.query("SELECT set_config('app.request_id', $1, true)", [context.requestId || '']);
    await client.query("SELECT set_config('app.ip', $1, true)", [context.ip || '']);

    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* connection already broken */
    }
    throw error;
  } finally {
    client.release();
  }
}

/** Single statement with a pooled client; no transaction, no app settings. */
export function query(text, params) {
  return pool.query(text, params);
}

export async function closePool() {
  await pool.end();
}

export async function healthCheck() {
  const result = await pool.query('SELECT now() AS now');
  return result.rows[0].now;
}
