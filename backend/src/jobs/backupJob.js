import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.config.js';
import { logger } from '../utils/logger.js';

/**
 * pg_dump-based backup. Restoring is deliberately not exposed over HTTP: an
 * endpoint that can replace the database is a liability. Use
 * scripts/restore_database.sh from the server console instead.
 */
const BACKUP_DIR = process.env.BACKUP_DIR || path.resolve(process.cwd(), 'backups');

export function runBackup() {
  return new Promise(async (resolve, reject) => {
    try {
      await mkdir(BACKUP_DIR, { recursive: true });
    } catch (error) {
      return reject(error);
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(BACKUP_DIR, `meditrack-${stamp}.sql`);
    const args = [
      '-h', env.db.host,
      '-p', String(env.db.port),
      '-U', env.db.user,
      '-d', env.db.database,
      '-f', file,
    ];

    const child = spawn(process.env.PG_DUMP || 'pg_dump', args, {
      env: { ...process.env, PGPASSWORD: env.db.password || '' },
    });

    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        logger.info('Backup written', { file });
        resolve({ file, stamp });
      } else {
        reject(new Error(stderr || `pg_dump exited with ${code}`));
      }
    });
  });
}

let timer = null;

export function startBackupJob(intervalMs = 24 * 60 * 60 * 1000) {
  timer = setInterval(() => {
    runBackup().catch((error) => logger.warn('Backup failed', { message: error.message }));
  }, intervalMs);
  timer.unref();
}

export function stopBackupJob() {
  if (timer) clearInterval(timer);
}
