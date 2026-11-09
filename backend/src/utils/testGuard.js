'use strict';

/**
 * utils/testGuard.js
 * Preflight Safety Guard for Automated Test Suites.
 *
 * Enforces absolute database and filesystem isolation before any mutating operations can run:
 * 1. Checks that NODE_ENV is explicitly 'test' (and APP_ENV, if set, is 'test') with zero fallback.
 * 2. Checks that configured DB name (env.db.name and process.env.DB_NAME) is strictly 'madani_infosphere_revision2_test'.
 * 3. Prohibits any connection where database is 'madani_infosphere' (development) or any disposable/historical DB.
 * 4. Checks that upload directory is isolated (points strictly to uploads_test and never to operational uploads).
 * 5. Executes a live connection handshake: `SELECT DATABASE() AS active_db`.
 * 6. Verifies that `active_db` returned by MySQL/MariaDB server is exactly 'madani_infosphere_revision2_test'.
 *
 * Never prints passwords, secrets, or sensitive credentials.
 * If any check fails, immediately terminates execution with an explicit error (fail-closed).
 */

const fs = require('fs');
const path = require('path');
const env = require('../config/env');

const REQUIRED_TEST_DB = 'madani_infosphere_revision2_test';

const PROHIBITED_DBS = Object.freeze([
  'madani_infosphere',
  'madani_infosphere_backup_test',
  'madani_infosphere_test',
  'madani_infosphere_revision1_test',
  'madani_infosphere_fresh_install_test',
  'madani_infosphere_migration_upgrade_test',
  'madani_infosphere_migration_20261024_test',
]);

const PROHIBITED_DEV_DB = 'madani_infosphere';

const REQUIRED_TEST_UPLOAD_DIR = path.resolve(__dirname, '../../uploads_test');
const PROHIBITED_DEV_UPLOAD_DIR = path.resolve(__dirname, '../../uploads');

/**
 * Validates test environment, target database configuration, and upload directory isolation
 * synchronously before any database connection or query is attempted.
 *
 * @param {object} [overrides] - Optional configuration overrides for isolated unit testing of the guard.
 * @param {string} [overrides.nodeEnv]
 * @param {string} [overrides.appEnv]
 * @param {string} [overrides.dbName]
 * @param {string} [overrides.uploadDir]
 * @returns {{ dbName: string, uploadDir: string }}
 */
function assertTestConfigIsolated(overrides = {}) {
  const hasNodeEnvOverride = Object.prototype.hasOwnProperty.call(overrides, 'nodeEnv');
  const hasAppEnvOverride = Object.prototype.hasOwnProperty.call(overrides, 'appEnv');
  const hasDbNameOverride = Object.prototype.hasOwnProperty.call(overrides, 'dbName');
  const hasUploadDirOverride = Object.prototype.hasOwnProperty.call(overrides, 'uploadDir');

  const rawNodeEnv = hasNodeEnvOverride ? overrides.nodeEnv : process.env.NODE_ENV;
  const rawAppEnv = hasAppEnvOverride ? overrides.appEnv : process.env.APP_ENV;

  // 1. Verify Node environment mode strictly (fail-closed, no fallback to development)
  const nodeEnvValid = typeof rawNodeEnv === 'string' && rawNodeEnv.trim() === 'test';
  const appEnvValid =
    rawAppEnv === undefined ||
    rawAppEnv === null ||
    (typeof rawAppEnv === 'string' && rawAppEnv.trim() === 'test');

  if (!nodeEnvValid || !appEnvValid) {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] Operasi pengujian dibatalkan!\n` +
      `  Lingkungan aktif bukan 'test' (NODE_ENV="${rawNodeEnv ?? ''}", APP_ENV="${rawAppEnv ?? ''}").\n` +
      `  DILARANG MENJALANKAN PENGUJIAN PADA LINGKUNGAN SELAIN TEST!`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  // 2. Verify configured database name in environment configuration
  const envDbName = env && env.db ? env.db.name : undefined;
  const procDbName = process.env.DB_NAME;
  const candidateDbName = hasDbNameOverride
    ? overrides.dbName
    : procDbName !== undefined
      ? procDbName
      : envDbName;

  if (!candidateDbName || typeof candidateDbName !== 'string' || candidateDbName.trim() === '') {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] Operasi pengujian dibatalkan!\n` +
      `  Nama database pada konfigurasi environment kosong atau tidak terdefinisi.\n` +
      `  Pemeriksaan digagalkan demi keselamatan data.`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  const normalizedDbName = candidateDbName.trim();

  // When not using test overrides, ensure env.db.name and process.env.DB_NAME do not conflict
  if (
    !hasDbNameOverride &&
    envDbName &&
    procDbName &&
    envDbName.trim() !== procDbName.trim()
  ) {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] Operasi pengujian dibatalkan!\n` +
      `  Terdeteksi ketidaksinkronan konfigurasi DB_NAME antara process.env ("${procDbName}") dan env.db.name ("${envDbName}").\n` +
      `  Pemeriksaan digagalkan secara fail-closed.`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  if (PROHIBITED_DBS.includes(normalizedDbName)) {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] Operasi pengujian dibatalkan!\n` +
      `  DILARANG MUTLAK mengonfigurasi database terlarang "${normalizedDbName}" untuk pengujian!\n` +
      `  Database yang dilarang: ${PROHIBITED_DBS.join(', ')}.`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  if (normalizedDbName !== REQUIRED_TEST_DB) {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] Operasi pengujian dibatalkan!\n` +
      `  Konfigurasi database aktif adalah "${normalizedDbName}", BUKAN "${REQUIRED_TEST_DB}".\n` +
      `  Pengujian hanya diizinkan pada database terisolasi "${REQUIRED_TEST_DB}".`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  // 3. Verify upload directory is strictly the isolated test directory
  const rawUploadDir = hasUploadDirOverride
    ? overrides.uploadDir
    : env && env.upload
      ? env.upload.dir
      : undefined;

  if (!rawUploadDir || typeof rawUploadDir !== 'string' || rawUploadDir.trim() === '') {
    const errorMsg = `[SAFETY_GUARD_ABORT] Konfigurasi upload directory kosong atau tidak terdefinisi.`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  const configuredUploadDir = path.resolve(rawUploadDir);

  if (configuredUploadDir === PROHIBITED_DEV_UPLOAD_DIR) {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] Operasi pengujian dibatalkan!\n` +
      `  Direktori upload terkonfigurasi ke direktori operasional development: "${configuredUploadDir}".\n` +
      `  DILARANG MUTLAK menggunakan direktori operasional saat pengujian.`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  if (configuredUploadDir !== REQUIRED_TEST_UPLOAD_DIR) {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] Operasi pengujian dibatalkan!\n` +
      `  Direktori upload terkonfigurasi ke "${configuredUploadDir}", BUKAN "${REQUIRED_TEST_UPLOAD_DIR}".\n` +
      `  Pengujian wajib menggunakan direktori upload terisolasi yang diizinkan.`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  if (!fs.existsSync(configuredUploadDir)) {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] Operasi pengujian dibatalkan!\n` +
      `  Direktori upload pengujian tidak ditemukan di penyimpanan: "${configuredUploadDir}".\n` +
      `  Pastikan direktori test uploads telah dibuat sebelum menjalankan pengujian.`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  return { dbName: normalizedDbName, uploadDir: configuredUploadDir };
}

/**
 * Asserts that the active database connection and filesystem are strictly isolated for testing.
 * @param {import('mysql2/promise').Pool} pool - The active database pool to verify.
 * @param {object} [overrides] - Optional configuration overrides for guard testing.
 * @returns {Promise<{ activeDb: string, uploadDir: string }>}
 */
async function assertTestDatabaseIsolated(pool, overrides = {}) {
  // 1-3. Validate environment, configured DB name, and upload directory BEFORE any DB query
  const { uploadDir: configuredUploadDir } = assertTestConfigIsolated(overrides);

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
    activeDb = String(rows[0].active_db).trim();
  } catch (err) {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] Gagal memverifikasi database aktif melalui query langsung:\n` +
      `  Pesan error: ${err.message}\n` +
      `  Seluruh operasi pengujian dihentikan sebelum menyentuh data apa pun.`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  // 5. Strict active database name assertion
  if (PROHIBITED_DBS.includes(activeDb)) {
    const errorMsg =
      `[SAFETY_GUARD_ABORT] KRITIKAL: Koneksi aktif MariaDB terhubung ke database TERLARANG "${activeDb}"!\n` +
      `  Seluruh operasi pengujian dihentikan SEKETIKA demi mencegah kerusakan data operasional.`;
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
  assertTestConfigIsolated,
  assertTestDatabaseIsolated,
  REQUIRED_TEST_DB,
  PROHIBITED_DBS,
  PROHIBITED_DEV_DB,
  REQUIRED_TEST_UPLOAD_DIR,
  PROHIBITED_DEV_UPLOAD_DIR,
};
