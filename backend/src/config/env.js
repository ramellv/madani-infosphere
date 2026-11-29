'use strict';

/**
 * config/env.js
 * Reads and validates environment variables at application startup.
 * Fails fast with a clear message if required variables are missing.
 * Never logs secret values.
 */

const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

const isTestEnv = process.env.NODE_ENV === 'test' || process.env.APP_ENV === 'test';

if (isTestEnv) {
  // In test mode, strictly load .env.test to prevent development database leakage.
  // Check backend/.env.test first, then repo root .env.test.
  const backendTestEnvPath = path.resolve(__dirname, '../../.env.test');
  const rootTestEnvPath = path.resolve(__dirname, '../../../.env.test');

  if (fs.existsSync(backendTestEnvPath)) {
    dotenv.config({ path: backendTestEnvPath, override: true });
  } else if (fs.existsSync(rootTestEnvPath)) {
    dotenv.config({ path: rootTestEnvPath, override: true });
  } else {
    console.warn(
      '[env] PERINGATAN: Mode test aktif, tetapi file .env.test tidak ditemukan.\n' +
      '       Salin backend/.env.test.example ke backend/.env.test untuk konfigurasi test yang terisolasi.'
    );
  }

  // Safety check: Test mode MUST strictly point to an isolated revision test database
  const ALLOWED_TEST_DATABASES = [
    'madani_infosphere_revision1_test',
    'madani_infosphere_revision2_test',
  ];
  if (!process.env.DB_NAME || !ALLOWED_TEST_DATABASES.includes(process.env.DB_NAME)) {
    console.error(
      `[env] FATAL: Mode test aktif, tetapi DB_NAME terkonfigurasi sebagai "${process.env.DB_NAME || '<EMPTY>'}".\n` +
      `       Pengujian backend DILARANG MUTLAK berjalan pada database selain basis data test terisolasi.\n` +
      `       Basis data test yang diizinkan: ${ALLOWED_TEST_DATABASES.join(', ')}.\n` +
      `       Periksa backend/.env.test Anda.`
    );
    process.exit(1);
  }
} else {
  // Standard development loading: load cwd .env then backend/.env
  dotenv.config();
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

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
  const exampleFile = isTestEnv ? 'backend/.env.test.example' : 'backend/.env.example';
  const targetFile = isTestEnv ? 'backend/.env.test' : 'backend/.env';
  console.error(
    `[env] FATAL: Variabel lingkungan wajib tidak ditemukan: ${missing.join(', ')}.\n` +
    `       Salin ${exampleFile} ke ${targetFile} lalu isi nilainya.`
  );
  process.exit(1);
}

// Warn if JWT_ACCESS_SECRET looks too short (< 32 chars)
if (process.env.JWT_ACCESS_SECRET.length < 32) {
  console.warn(
    '[env] PERINGATAN: JWT_ACCESS_SECRET kurang dari 32 karakter. Gunakan string acak yang lebih panjang di produksi.'
  );
}

// Deterministic upload directory resolution (eliminates process.cwd() ambiguity)
const defaultUploadDir = isTestEnv ? './uploads_test' : './uploads';
const rawUploadDir = process.env.UPLOAD_DIR || defaultUploadDir;
const resolvedUploadDir = path.isAbsolute(rawUploadDir)
  ? rawUploadDir
  : path.resolve(__dirname, '../../', rawUploadDir);

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT, 10) || 4000,
  host: process.env.HOST || '0.0.0.0',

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
    dir: resolvedUploadDir,
    maxMb: parseInt(process.env.MAX_UPLOAD_MB, 10) || 25,
  },

  searchServiceUrl: process.env.SEARCH_SERVICE_URL || 'http://localhost:8000',
};

module.exports = env;
