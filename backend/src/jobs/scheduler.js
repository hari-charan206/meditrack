import { query } from '../config/db.config.js';
import { logger } from '../utils/logger.js';

/**
 * The scheduler that makes MediTrack independent of pg_cron. When pg_cron is
 * available the database also schedules these, and the functions are idempotent,
 * so running both is harmless.
 */
const JOBS = [
  { name: 'expiry-scan', fn: 'inventory.fn_job_daily_expiry_scan()', everyMs: 6 * 60 * 60 * 1000 },
  { name: 'low-stock', fn: 'inventory.fn_job_low_stock_check()', everyMs: 30 * 60 * 1000 },
  { name: 'refresh-views', fn: 'audit.fn_job_refresh_views()', everyMs: 12 * 60 * 60 * 1000 },
  { name: 'expire-access', fn: 'auth.fn_job_expire_temporary_access()', everyMs: 24 * 60 * 60 * 1000 },
  { name: 'cleanup', fn: 'audit.fn_job_cleanup_sessions()', everyMs: 24 * 60 * 60 * 1000 },
];

const timers = [];
const lastRun = new Map();

async function run(job) {
  try {
    const { rows } = await query(`SELECT ${job.fn} AS affected`);
    lastRun.set(job.name, new Date().toISOString());
    logger.info(`Job ${job.name} finished`, { affected: rows[0]?.affected });
  } catch (error) {
    logger.warn(`Job ${job.name} failed`, { message: error.message });
  }
}

export function startScheduler() {
  for (const job of JOBS) {
    const timer = setInterval(() => run(job), job.everyMs);
    timer.unref();
    timers.push(timer);
  }
  // One cheap pass shortly after boot, so a fresh install has alerts.
  setTimeout(() => {
    run(JOBS[1]);
    run(JOBS[0]);
  }, 8_000).unref();

  logger.info('Background scheduler started', { jobs: JOBS.map((job) => job.name) });
}

export function stopScheduler() {
  timers.forEach(clearInterval);
  timers.length = 0;
}

export function schedulerStatus() {
  return JOBS.map((job) => ({ name: job.name, everyMs: job.everyMs, lastRun: lastRun.get(job.name) || null }));
}
