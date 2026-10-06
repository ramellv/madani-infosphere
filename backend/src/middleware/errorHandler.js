'use strict';

/**
 * middleware/errorHandler.js
 * Global Express error handler.
 *
 * Recognises AppError instances and maps them to the PRD error envelope:
 *   { error: { code, message, details } }
 *
 * Unknown errors are mapped to INTERNAL_ERROR 500 with a generic message so
 * that stack traces / sensitive information are never sent to the client (AC-0.5).
 */

const env = require('../config/env');

/**
 * Minimal AppError constructor used across the codebase.
 *
 * Usage:
 *   throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
 *   throw new AppError('VALIDATION_ERROR', 400, 'Input tidak valid.', [{ field: 'email', message: '...' }]);
 */
class AppError extends Error {
  /**
   * @param {string} code      PRD error code (e.g. 'NOT_FOUND')
   * @param {number} status    HTTP status code
   * @param {string} message   Human-readable message (Indonesian)
   * @param {any}    [details] Optional structured details
   */
  constructor(code, status, message, details) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/**
 * @param {Error} err
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} _next
 */
function errorHandler(err, req, res, _next) {
  // Always log the full error server-side
  console.error(`[errorHandler] ${req.method} ${req.path}`, err);

  if (err instanceof AppError) {
    const body = {
      error: {
        code: err.code,
        message: err.message,
      },
    };
    if (err.details !== undefined) {
      body.error.details = err.details;
    }
    return res.status(err.status).json(body);
  }

  // Unknown error — do NOT leak internals in production
  const isProduction = env.nodeEnv === 'production';
  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Terjadi kesalahan pada server.',
      ...(isProduction ? {} : { details: err.message }),
    },
  });
}

module.exports = { errorHandler, AppError };
