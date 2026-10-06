'use strict';

/**
 * middleware/notFound.js
 * Handles requests to unknown routes.
 * Returns 404 with the standard error envelope (AC-0.4).
 */

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} _next
 */
function notFound(req, res, _next) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Rute tidak ditemukan: ${req.method} ${req.path}`,
    },
  });
}

module.exports = notFound;
