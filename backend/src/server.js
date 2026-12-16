import { createApp } from './app.js';
import { env } from './config/env.config.js';
import { closePool, healthCheck, query } from './config/db.config.js';
import { logger } from './utils/logger.js';
import { startScheduler } from './jobs/scheduler.js';
import { startDbListener, stopDbListener } from './jobs/dbListener.job.js';

const app = createApp();
let server;

async function bootstrap() {
  try {
    const now = await healthCheck();
    logger.info('Database reachable', { now });

    // Keep a rolling window of sales/audit partitions. Without this, the first
    // bill of a new month would fail once the seeded window runs out.
    try {
      const { rows } = await query('SELECT audit.fn_ensure_partitions(6) AS created');
      logger.info('Partitions ensured', { created: rows[0].created });
    } catch (error) {
      logger.warn('Could not ensure partitions', { message: error.message });
    }

    server = app.listen(env.port, () => {
      logger.info(`MediTrack API listening on http://localhost:${env.port}`);
    });

    startScheduler();
    await startDbListener();
  } catch (error) {
    logger.error('Startup failed', { message: error.message });
    process.exitCode = 1;
  }
}

async function shutdown(signal) {
  logger.info(`Received ${signal}, shutting down`);
  await stopDbListener();
  server?.close(() => logger.info('HTTP server closed'));
  await closePool();
  setTimeout(() => process.exit(0), 200).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => logger.error('Unhandled rejection', { reason: String(reason) }));

bootstrap();
