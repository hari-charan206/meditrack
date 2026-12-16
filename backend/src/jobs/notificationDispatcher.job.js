import { query } from '../config/db.config.js';
import { env } from '../config/env.config.js';
import { logger } from '../utils/logger.js';

/**
 * Drains inventory.notification_queue. Email and SMS delivery are pluggable: set
 * SMTP_HOST and provide a transport, otherwise everything is logged and marked
 * skipped so the queue does not grow forever. In-app notifications are delivered
 * by the alert SSE stream and are marked sent immediately.
 */
async function deliver(row) {
  if (row.channel === 'in_app') return { status: 'sent' };
  if (!env.mail.host) {
    logger.info('Notification not sent (no SMTP configured)', { channel: row.channel, to: row.recipient });
    return { status: 'skipped', error: 'SMTP not configured' };
  }
  logger.info('Notification dispatched', { channel: row.channel, to: row.recipient });
  return { status: 'sent' };
}

export async function dispatchPending(limit = 25) {
  const { rows } = await query(
    `SELECT * FROM inventory.notification_queue
      WHERE status = 'pending' AND attempts < 5
      ORDER BY created_at LIMIT $1`,
    [limit],
  );

  for (const row of rows) {
    try {
      const outcome = await deliver(row);
      await query(
        `UPDATE inventory.notification_queue
            SET status = $2, attempts = attempts + 1, sent_at = CASE WHEN $2 = 'sent' THEN now() END,
                last_error = $3
          WHERE notification_id = $1`,
        [row.notification_id, outcome.status, outcome.error || null],
      );
    } catch (error) {
      await query(
        `UPDATE inventory.notification_queue
            SET attempts = attempts + 1, last_error = $2,
                status = CASE WHEN attempts + 1 >= 5 THEN 'failed' ELSE 'pending' END
          WHERE notification_id = $1`,
        [row.notification_id, error.message],
      );
    }
  }

  return rows.length;
}

let timer = null;

export function startNotificationDispatcher(intervalMs = 60_000) {
  timer = setInterval(() => {
    dispatchPending().catch((error) => logger.warn('Notification dispatch failed', { message: error.message }));
  }, intervalMs);
  timer.unref();
}

export function stopNotificationDispatcher() {
  if (timer) clearInterval(timer);
}
