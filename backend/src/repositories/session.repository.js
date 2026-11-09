'use strict';

/**
 * repositories/session.repository.js
 * Parameterized database queries for sessions table, including
 * UTC-consistent 30-minute idle timeout validation and fail-closed
 * operational error mapping when schema prerequisites are missing.
 */

const pool = require('../db/pool');
const { AppError } = require('../middleware/errorHandler');

const SESSION_IDLE_TIMEOUT_MINUTES = 30;

const DB_CONNECTIVITY_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'PROTOCOL_CONNECTION_LOST',
  'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EHOSTUNREACH',
  'ER_CON_COUNT_ERROR',
  'ER_SERVER_SHUTDOWN',
]);

/**
 * Maps database schema/connectivity errors on `sessions` into fail-closed
 * operational AppErrors without executing DDL or leaking internal SQL/secrets.
 *
 * @param {Error & { code?: string, errno?: number, sqlMessage?: string }} err
 * @returns {Error}
 */
function mapSessionQueryError(err) {
  if (!err || err instanceof AppError) {
    return err;
  }

  const rawMsg = String(err.sqlMessage || err.message || '');

  if (
    (err.code === 'ER_BAD_FIELD_ERROR' || err.errno === 1054) &&
    /last_activity_at/i.test(rawMsg)
  ) {
    console.error(
      '[SESSION_SCHEMA_ERROR] Kolom sessions.last_activity_at belum tersedia di database. ' +
      'Terapkan migrasi Sub-Tahap 1A (backend/migrations/20261029_001_tahap1_roles_and_session_activity.sql) terlebih dahulu.'
    );
    return new AppError(
      'SERVICE_UNAVAILABLE',
      503,
      'Layanan autentikasi belum siap karena migrasi skema sesi database (sessions.last_activity_at) belum diterapkan. Hubungi administrator sistem.'
    );
  }

  if (
    (err.code === 'ER_NO_SUCH_TABLE' || err.errno === 1146) &&
    /sessions/i.test(rawMsg)
  ) {
    console.error('[SESSION_SCHEMA_ERROR] Tabel sessions belum tersedia di database.');
    return new AppError(
      'SERVICE_UNAVAILABLE',
      503,
      'Layanan autentikasi belum siap karena tabel sesi database belum tersedia. Hubungi administrator sistem.'
    );
  }

  if (err.code && DB_CONNECTIVITY_ERROR_CODES.has(err.code)) {
    return new AppError(
      'SERVICE_UNAVAILABLE',
      503,
      'Layanan database sedang tidak tersedia untuk memvalidasi sesi autentikasi.'
    );
  }

  return err;
}

/**
 * Executes a parameterized query against `sessions` with fail-closed error mapping.
 *
 * @param {string} query
 * @param {Array<any>} [params]
 * @returns {Promise<[any, any]>}
 */
async function executeSessionQuery(query, params = [], connection = null) {
  try {
    return await (connection || pool).query(query, params);
  } catch (err) {
    throw mapSessionQueryError(err);
  }
}

/**
 * Inserts a new session record with explicit UTC `last_activity_at`.
 *
 * @param {object} params
 * @param {number} params.userId
 * @param {string} params.tokenHash
 * @param {Date|string} params.expiresAt
 * @param {string|null} params.userAgent
 * @returns {Promise<number>} Inserted session_id
 */
async function createSession({ userId, tokenHash, expiresAt, userAgent }) {
  const query = `
    INSERT INTO sessions (user_id, token_hash, last_activity_at, expires_at, user_agent)
    VALUES (?, ?, UTC_TIMESTAMP(), ?, ?)
  `;
  const [result] = await executeSessionQuery(query, [userId, tokenHash, expiresAt, userAgent]);
  return result.insertId;
}

/**
 * Finds an active (neither absolute-expired nor idle-expired) session by SHA-256 token hash.
 * Comparisons strictly use UTC_TIMESTAMP() guaranteed by connection pool time_zone setting.
 *
 * @param {string} tokenHash
 * @param {number} [idleTimeoutMinutes=SESSION_IDLE_TIMEOUT_MINUTES]
 * @returns {Promise<object|null>}
 */
async function findActiveSessionByHash(
  tokenHash,
  idleTimeoutMinutes = SESSION_IDLE_TIMEOUT_MINUTES
) {
  const query = `
    SELECT session_id, user_id, token_hash, last_activity_at, expires_at, user_agent
    FROM sessions
    WHERE token_hash = ?
      AND expires_at > UTC_TIMESTAMP()
      AND last_activity_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? MINUTE)
    LIMIT 1
  `;
  const [rows] = await executeSessionQuery(query, [tokenHash, idleTimeoutMinutes]);
  return rows[0] || null;
}

/**
 * Finds a session row by SHA-256 token hash together with server-evaluated UTC expiry
 * and idle-timeout flags so expired/idle rows can be cleaned up deterministically on refresh.
 *
 * @param {string} tokenHash
 * @param {number} [idleTimeoutMinutes=SESSION_IDLE_TIMEOUT_MINUTES]
 * @returns {Promise<object|null>}
 */
async function findSessionByHashWithState(
  tokenHash,
  idleTimeoutMinutes = SESSION_IDLE_TIMEOUT_MINUTES
) {
  const query = `
    SELECT
      session_id,
      user_id,
      last_activity_at,
      expires_at,
      user_agent,
      (expires_at <= UTC_TIMESTAMP()) AS is_expired,
      (last_activity_at <= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? MINUTE)) AS is_idle,
      (last_activity_at < UTC_TIMESTAMP()) AS needs_activity_touch
    FROM sessions
    WHERE token_hash = ?
    LIMIT 1
  `;
  const [rows] = await executeSessionQuery(query, [idleTimeoutMinutes, tokenHash]);
  return rows[0] || null;
}

/**
 * Single-query indexed lookup joining `sessions` (by PRIMARY KEY session_id) with
 * `users`, `roles`, and `divisions` to validate session validity, 30-minute idle timeout,
 * user active status, and live role_id without selecting `hashed_password` or `token_hash`.
 *
 * @param {number} sessionId
 * @param {number} userId
 * @param {number} [idleTimeoutMinutes=SESSION_IDLE_TIMEOUT_MINUTES]
 * @returns {Promise<object|null>}
 */
async function findSessionAuthContextById(
  sessionId,
  userId,
  idleTimeoutMinutes = SESSION_IDLE_TIMEOUT_MINUTES
) {
  const query = `
    SELECT
      s.session_id,
      s.user_id,
      s.last_activity_at,
      s.expires_at,
      (s.expires_at <= UTC_TIMESTAMP()) AS is_expired,
      (s.last_activity_at <= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? MINUTE)) AS is_idle,
      (s.last_activity_at < UTC_TIMESTAMP()) AS needs_activity_touch,
      u.user_id AS db_user_id,
      u.division_id,
      u.role_id,
      u.full_name,
      u.email,
      u.is_active,
      r.role_name,
      d.division_name
    FROM sessions s
    LEFT JOIN users u ON u.user_id = s.user_id
    LEFT JOIN roles r ON r.role_id = u.role_id
    LEFT JOIN divisions d ON d.division_id = u.division_id
    WHERE s.session_id = ?
      AND s.user_id = ?
    LIMIT 1
  `;
  const [rows] = await executeSessionQuery(query, [idleTimeoutMinutes, sessionId, userId]);
  return rows[0] || null;
}

/**
 * Atomically updates `last_activity_at = UTC_TIMESTAMP()` ONLY IF the session
 * still exists, belongs to `userId`, has not passed `expires_at`, and has not
 * exceeded the 30-minute idle timeout window (preventing expired session resurrection).
 *
 * Safely handles same-second concurrent updates where MySQL `affectedRows` (changed rows)
 * is 0 even though the row matched and remains active.
 *
 * @param {number} sessionId
 * @param {number} userId
 * @param {number} [idleTimeoutMinutes=SESSION_IDLE_TIMEOUT_MINUTES]
 * @returns {Promise<boolean>} True if session remains valid and active, false if expired/revoked
 */
async function touchSessionActivity(
  sessionId,
  userId,
  idleTimeoutMinutes = SESSION_IDLE_TIMEOUT_MINUTES
) {
  const updateQuery = `
    UPDATE sessions
    SET last_activity_at = UTC_TIMESTAMP()
    WHERE session_id = ?
      AND user_id = ?
      AND expires_at > UTC_TIMESTAMP()
      AND last_activity_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? MINUTE)
  `;
  const [result] = await executeSessionQuery(updateQuery, [
    sessionId,
    userId,
    idleTimeoutMinutes,
  ]);

  if (result && result.affectedRows > 0) {
    return true;
  }

  // Disambiguate same-second concurrent no-op write vs concurrent revocation/expiry
  const verifyQuery = `
    SELECT session_id
    FROM sessions
    WHERE session_id = ?
      AND user_id = ?
      AND expires_at > UTC_TIMESTAMP()
      AND last_activity_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? MINUTE)
    LIMIT 1
  `;
  const [rows] = await executeSessionQuery(verifyQuery, [
    sessionId,
    userId,
    idleTimeoutMinutes,
  ]);
  return Boolean(rows && rows[0]);
}

/**
 * Deletes a session by token hash.
 *
 * @param {string} tokenHash
 * @returns {Promise<number>} Number of deleted rows
 */
async function deleteSessionByHash(tokenHash) {
  const query = `
    DELETE FROM sessions
    WHERE token_hash = ?
  `;
  const [result] = await executeSessionQuery(query, [tokenHash]);
  return result.affectedRows;
}

/**
 * Deletes a session by session_id.
 *
 * @param {number} sessionId
 * @returns {Promise<number>} Number of deleted rows
 */
async function deleteSessionById(sessionId) {
  const query = `
    DELETE FROM sessions
    WHERE session_id = ?
  `;
  const [result] = await executeSessionQuery(query, [sessionId]);
  return result.affectedRows;
}

/**
 * Deletes a session by session_id scoped to user_id (used as logout fallback via verified JWT `sid`).
 *
 * @param {number} sessionId
 * @param {number} userId
 * @returns {Promise<number>} Number of deleted rows
 */
async function deleteSessionByIdAndUserId(sessionId, userId) {
  const query = `
    DELETE FROM sessions
    WHERE session_id = ?
      AND user_id = ?
  `;
  const [result] = await executeSessionQuery(query, [sessionId, userId]);
  return result.affectedRows;
}

/**
 * Cleans up absolute-expired and idle-expired sessions for a specific user.
 *
 * @param {number} userId
 * @param {number} [idleTimeoutMinutes=SESSION_IDLE_TIMEOUT_MINUTES]
 * @returns {Promise<number>} Number of deleted rows
 */
async function deleteExpiredSessionsByUserId(
  userId,
  idleTimeoutMinutes = SESSION_IDLE_TIMEOUT_MINUTES
) {
  const query = `
    DELETE FROM sessions
    WHERE user_id = ?
      AND (
        expires_at <= UTC_TIMESTAMP()
        OR last_activity_at <= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? MINUTE)
      )
  `;
  const [result] = await executeSessionQuery(query, [userId, idleTimeoutMinutes]);
  return result.affectedRows;
}

/**
 * Deletes all sessions for a specific user (used when deactivating account or resetting/changing password).
 *
 * @param {number} userId
 * @returns {Promise<number>} Number of deleted rows
 */
async function deleteAllSessionsByUserId(userId, connection = null) {
  const query = `
    DELETE FROM sessions
    WHERE user_id = ?
  `;
  const [result] = await executeSessionQuery(query, [userId], connection);
  return result.affectedRows;
}

module.exports = {
  SESSION_IDLE_TIMEOUT_MINUTES,
  mapSessionQueryError,
  createSession,
  findActiveSessionByHash,
  findSessionByHashWithState,
  findSessionAuthContextById,
  touchSessionActivity,
  deleteSessionByHash,
  deleteSessionById,
  deleteSessionByIdAndUserId,
  deleteExpiredSessionsByUserId,
  deleteAllSessionsByUserId,
};
