import rateLimit from 'express-rate-limit';
import { env } from '../config/env.config.js';

const json = (message) => (req, res) =>
  res.status(429).json({ ok: false, error: { message } });

/** Brute-force protection on sign-in: 10 attempts per 15 minutes per IP+username. */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}:${String(req.body?.username || '').toLowerCase()}`,
  handler: json('Too many sign-in attempts. Try again in a few minutes.'),
});

/** General API ceiling; generous enough for a POS screen that polls alerts. */
export const apiLimiter = rateLimit({
  windowMs: env.rateLimit.windowMs,
  limit: env.rateLimit.limit,
  standardHeaders: true,
  legacyHeaders: false,
  handler: json('Too many requests. Please slow down.'),
});

/** Writes that create documents get their own, smaller budget. */
export const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  handler: json('Too many changes in a short time. Please wait a moment.'),
});
