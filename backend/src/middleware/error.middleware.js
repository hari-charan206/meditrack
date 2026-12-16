import { logger } from '../utils/logger.js';

/**
 * Turns database errors raised by triggers and procedures into messages a
 * pharmacist can act on. The database is where the rules live, so its errors are
 * the primary channel for "you cannot do this, and here is why".
 */
const SQLSTATE = {
  '42501': { status: 403, message: 'Not permitted' },        // permission / limit / last-admin
  '23514': { status: 422, message: 'Rule violated' },         // check / expired batch / stock
  '23503': { status: 404, message: 'Referenced record not found' },
  '23505': { status: 409, message: 'That record already exists' },
  '22023': { status: 400, message: 'Invalid input' },
  '22P02': { status: 400, message: 'Invalid value format' },
  '40001': { status: 409, message: 'Conflicting change, please retry' },
  '40P01': { status: 409, message: 'Deadlock detected, please retry' },
  '42P01': { status: 500, message: 'Database object missing, run the migrations' },
};

export function notFound(req, res) {
  res.status(404).json({ ok: false, error: { message: `No route ${req.method} ${req.originalUrl}` } });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(error, req, res, next) {
  const mapped = SQLSTATE[error.code];
  const status = error.status || mapped?.status || 500;

  if (status >= 500) {
    logger.error('Unhandled error', {
      message: error.message,
      code: error.code,
      requestId: req.id,
      stack: process.env.NODE_ENV === 'production' ? undefined : error.stack,
    });
  } else {
    logger.warn('Request rejected', { message: error.message, code: error.code, requestId: req.id });
  }

  res.status(status).json({
    ok: false,
    error: {
      message: error.message || mapped?.message || 'Something went wrong',
      code: error.code || undefined,
      details: error.detail || undefined,
      hint: error.hint || undefined,
      requestId: req.id,
    },
  });
}

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}
