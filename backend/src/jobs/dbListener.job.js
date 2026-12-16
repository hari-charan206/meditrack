import pg from 'pg';
import { env } from '../config/env.config.js';
import { logger } from '../utils/logger.js';

/**
 * PostgreSQL NOTIFY -> Server-Sent Events.
 * The 590 trigger raises alerts and notifies; this bridges them to the browser so
 * the alert bell updates without polling. A dropped connection is retried with
 * backoff, because a silent listener would look like "no alerts" to the user.
 */
const subscribers = new Set();
let client = null;
let retryTimer = null;
let backoff = 1_000;

export function subscribeAlerts(res) {
  subscribers.add(res);
  res.write(`event: ready\ndata: ${JSON.stringify({ connected: true })}\n\n`);
  return () => subscribers.delete(res);
}

function broadcast(payload) {
  const message = `event: alert\ndata: ${payload}\n\n`;
  for (const res of subscribers) {
    try {
      res.write(message);
    } catch {
      subscribers.delete(res);
    }
  }
}

async function connect() {
  client = new pg.Client(env.db);
  client.on('notification', (notification) => {
    if (notification.channel === 'meditrack_alerts') broadcast(notification.payload);
  });
  client.on('error', (error) => {
    logger.warn('Alert listener error', { message: error.message });
    scheduleReconnect();
  });
  client.on('end', scheduleReconnect);

  await client.connect();
  await client.query('LISTEN meditrack_alerts');
  backoff = 1_000;
  logger.info('Listening for database alerts on channel meditrack_alerts');
}

function scheduleReconnect() {
  if (retryTimer) return;
  retryTimer = setTimeout(async () => {
    retryTimer = null;
    try {
      await connect();
    } catch (error) {
      logger.warn('Alert listener reconnect failed', { message: error.message });
      backoff = Math.min(backoff * 2, 30_000);
      scheduleReconnect();
    }
  }, backoff);
  retryTimer.unref();
}

export async function startDbListener() {
  try {
    await connect();
  } catch (error) {
    logger.warn('Alert listener unavailable at start-up', { message: error.message });
    scheduleReconnect();
  }
}

export async function stopDbListener() {
  if (retryTimer) clearTimeout(retryTimer);
  if (client) {
    try {
      await client.end();
    } catch {
      /* already closed */
    }
  }
}
