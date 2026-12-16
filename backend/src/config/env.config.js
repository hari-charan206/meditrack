import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: process.env.ENV_FILE || path.resolve(here, '../../../.env') });

const required = ['DB_NAME', 'DB_USER', 'JWT_SECRET'];

function missing() {
  return required.filter((key) => !process.env[key]);
}

if (missing().length > 0) {
  throw new Error(
    `Missing environment variables: ${missing().join(', ')}. Copy .env.example to .env and fill them in.`,
  );
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.API_PORT || 4000),
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || undefined,
    max: Number(process.env.DB_POOL_MAX || 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  },
  jwt: {
    secret: process.env.JWT_SECRET,
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshDays: Number(process.env.JWT_REFRESH_DAYS || 7),
    refreshTokenBytes: Number(process.env.JWT_REFRESH_BYTES || 48),
  },
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  app: {
    nearExpiryDays: [30, 60, 90],
    pageSize: Number(process.env.PAGE_SIZE || 25),
    maxPageSize: 200,
    lockoutAttempts: Number(process.env.LOCKOUT_ATTEMPTS || 5),
    lockoutMinutes: Number(process.env.LOCKOUT_MINUTES || 15),
  },
  mail: {
    host: process.env.SMTP_HOST || null,
    from: process.env.SMTP_FROM || 'no-reply@meditrack.local',
  },
  rateLimit: {
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || (process.env.NODE_ENV === 'production' ? 60_000 : 60_000),
    limit: Number(process.env.RATE_LIMIT_MAX) || (process.env.NODE_ENV === 'production' ? 300 : 500),
  },
  isProduction: (process.env.NODE_ENV || 'development') === 'production',
};
