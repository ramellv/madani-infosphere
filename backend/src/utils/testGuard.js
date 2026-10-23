'use strict';

/**
 * utils/testGuard.js
 * Preflight Safety Guard for Automated Test Suites.
 *
 * Enforces absolute database and filesystem isolation before any mutating operations can run:
 * 1. Checks that NODE_ENV or APP_ENV is explicitly 'test'.
 * 2. Checks that env.db.name is strictly 'madani_infosphere_test'.
 * 3. Prohibits any connection where database is 'madani_infosphere' (development).
 * 4. Executes a live connection handshake: `SELECT DATABASE() AS active_db`.
 * 5. Verifies that `active_db` returned by MySQL/MariaDB server is exactly 'madani_infosphere_test'.
 * 6. Checks that upload directory is isolated (does not point to production/development uploads).
 *
 * Never prints passwords, secrets, or sensitive credentials.
 * If any check fails, immediately terminates execution with an explicit error.
 */

const path = require('path');
const env = require('../config/env');

const REQUIRED_TEST_DB = 'madani_infosphere_test';
const PROHIBITED_DEV_DB = 'madani_infosphere';

/**
 * Asserts that the active database connection and filesystem are strictly isolated for testing.
 * @param {import('mysql2/promise').Pool} pool - The active database pool to verify.
 * @returns {Promise<{ activeDb: string, uploadDir: string }>}
 */
async function assertTestDatabaseIsolated(pool) {
  // 1. Verify Node environment mode
  const isTest = process.env.NODE_ENV === 'test' || process.env.APP_ENV === 'test';
  if (!isTest) {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] Operasi pengujian dibatalkan!\n` +
      `  Lingkungan aktif bukan 'test' (NODE_ENV="${process.env.NODE_ENV}").\n` +
      `  DILARANG MENJALANKAN PENGUJIAN PADA LINGKUNGAN SELAIN TEST!`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  // 2. Verify configured database name in environment configuration
  if (env.db.name !== REQUIRED_TEST_DB) {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] Operasi pengujian dibatalkan!\n` +
      `  Konfigurasi database aktif adalah "${env.db.name}", BUKAN "${REQUIRED_TEST_DB}".\n` +
      `  DILARANG MUTLAK menjalankan pengujian mutatif pada database development "${PROHIBITED_DEV_DB}"!`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  // 3. Verify upload directory is not the development upload directory
  const devUploadDir = path.resolve(__dirname, '../../uploads');
  const configuredUploadDir = path.resolve(env.upload.dir);
  if (configuredUploadDir === devUploadDir) {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] Operasi pengujian dibatalkan!\n` +
      `  Direktori upload terkonfigurasi ke direktori development: "${configuredUploadDir}".\n` +
      `  Pengujian wajib menggunakan direktori upload terpisah (misalnya backend/uploads_test).`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  // 4. Live connection handshake with the database server
  if (!pool || typeof pool.query !== 'function') {
    const errorMsg = `[SAFETY_GUARD_ABORT] Database pool tidak valid atau belum diinisialisasi.`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  let activeDb;
  try {
    const [rows] = await pool.query('SELECT DATABASE() AS active_db');
    if (!rows || rows.length === 0 || !rows[0].active_db) {
      throw new Error('Server tidak mengembalikan nama database aktif (SELECT DATABASE() bernilai NULL).');
    }
    activeDb = rows[0].active_db;
  } catch (err) {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] Gagal memverifikasi database aktif melalui query:\n` +
      `  Pesan error: ${err.message}\n` +
      `  Seluruh operasi pengujian dihentikan sebelum menyentuh data apa pun.`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  // 5. Strict active database name assertion
  if (activeDb === PROHIBITED_DEV_DB) {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] KRITIKAL: Koneksi aktif MariaDB terhubung ke database DEVELOPMENT "${PROHIBITED_DEV_DB}"!\n` +
      `  Seluruh operasi pengujian dihentikan SEKETIKA demi mencegah kerusakan data development.`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  if (activeDb !== REQUIRED_TEST_DB) {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] Koneksi aktif MariaDB terhubung ke database "${activeDb}", BUKAN "${REQUIRED_TEST_DB}".\n` +
      `  Pengujian dibatalkan seketika demi integritas data.`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  console.log(`[TEST_GUARD] Preflight check passed: connected to isolated test database "${activeDb}".`);
  console.log(`[TEST_GUARD] Isolated test upload directory: "${configuredUploadDir}".`);

  return { activeDb, uploadDir: configuredUploadDir };
}

module.exports = {
  assertTestDatabaseIsolated,
  REQUIRED_TEST_DB,
  PROHIBITED_DEV_DB,
};
