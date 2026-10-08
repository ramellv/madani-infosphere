'use strict';

/**
 * middleware/rateLimit.js
 * In-memory sliding window rate limiter for login attempts.
 *
 * Requirements:
 * - 10 attempts per 15-minute window per IP (configurable via env)
 * - HTTP 429 RATE_LIMITED on limit exceeded
 * - Reset on restart, zero external dependencies
 */

const env = require('../config/env');
const { AppError } = require('./errorHandler');

function createRateLimiter({ max = 10, windowMs = 15 * 60 * 1000 } = {}) {
  const ipAttempts = new Map();

  // Lazy cleanup timer every 5 minutes to prevent memory leak
  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [ip, timestamps] of ipAttempts.entries()) {
      const active = timestamps.filter((t) => t > now - windowMs);
      if (active.length === 0) {
        ipAttempts.delete(ip);
      } else {
        ipAttempts.set(ip, active);
      }
    }
  }, 5 * 60 * 1000);

  // Unref interval so it does not prevent node process exit
  if (cleanupInterval.unref) {
    cleanupInterval.unref();
  }

  function rateLimiter(req, _res, next) {
    const ip = req.ip || (req.socket && req.socket.remoteAddress) || 'unknown';

    const now = Date.now();
    const timestamps = (ipAttempts.get(ip) || []).filter((t) => t > now - windowMs);

    if (timestamps.length >= max) {
      return next(
        new AppError('RATE_LIMITED', 429, 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.')
      );
    }

    timestamps.push(now);
    ipAttempts.set(ip, timestamps);
    next();
  }

  rateLimiter.reset = () => ipAttempts.clear();

  return rateLimiter;
}

const loginRateLimiter = createRateLimiter({
  max: env.rateLimit.loginMax,
  windowMs: env.rateLimit.loginWindowMin * 60 * 1000,
});

module.exports = {
  createRateLimiter,
  loginRateLimiter,
};
