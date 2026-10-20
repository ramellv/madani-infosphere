'use strict';

/**
 * config/env.js
 * Reads and validates environment variables at application startup.
 * Fails fast with a clear message if required variables are missing.
 * Never logs secret values.
 */

const path = require('path');
require('dotenv').config();
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });


// Variables that MUST be non-empty for the application to start (AC-0.2)
const REQUIRED_NON_EMPTY_VARS = ['DB_HOST', 'DB_USER', 'DB_NAME', 'JWT_ACCESS_SECRET'];

const missing = REQUIRED_NON_EMPTY_VARS.filter((key) => {
  const val = process.env[key];
  return val === undefined || val === null || val.trim() === '';
});

// DB_PASSWORD must be defined in env (can be empty string in local development)
if (process.env.DB_PASSWORD === undefined) {
  missing.push('DB_PASSWORD');
}

if (missing.length > 0) {
  console.error(
    `[env] FATAL: Variabel lingkungan wajib tidak ditemukan: ${missing.join(', ')}.\n` +
      `       Salin backend/.env.example ke backend/.env lalu isi nilainya.`
  );
  process.exit(1);
}

// Warn if JWT_ACCESS_SECRET looks too short (< 32 chars)
if (process.env.JWT_ACCESS_SECRET.length < 32) {
  console.warn(
    '[env] PERINGATAN: JWT_ACCESS_SECRET kurang dari 32 karakter. Gunakan string acak yang lebih panjang di produksi.'
  );
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT, 10) || 4000,

  db: {
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT, 10) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    name: process.env.DB_NAME,
  },

  // JWT values used by Module 1; validated here so startup fails early
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET,
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    issuer: process.env.JWT_ISSUER || 'madani-infosphere',
  },

  refreshTokenTtlDays: parseInt(process.env.REFRESH_TOKEN_TTL_DAYS, 10) || 7,
  bcryptCost: parseInt(process.env.BCRYPT_COST, 10) || 10,

  cookie: {
    secure: process.env.COOKIE_SECURE === 'true',
    sameSite: process.env.COOKIE_SAMESITE || process.env.COOKIE_SAME_SITE || 'lax',
    domain: process.env.COOKIE_DOMAIN || undefined,
  },

  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',

  rateLimit: {
    loginMax: parseInt(process.env.LOGIN_RATE_LIMIT_MAX, 10) || 10,
    loginWindowMin: parseInt(process.env.LOGIN_RATE_LIMIT_WINDOW_MIN, 10) || 15,
  },

  upload: {
    dir: process.env.UPLOAD_DIR || './uploads',
    maxMb: parseInt(process.env.MAX_UPLOAD_MB, 10) || 25,
  },

  searchServiceUrl: process.env.SEARCH_SERVICE_URL || 'http://localhost:8000',
};

module.exports = env;
