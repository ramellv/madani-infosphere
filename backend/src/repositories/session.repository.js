'use strict';

/**
 * repositories/session.repository.js
 * Parameterized database queries for sessions table.
 */

const pool = require('../db/pool');

/**
 * Inserts a new session record.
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
    INSERT INTO sessions (user_id, token_hash, expires_at, user_agent)
    VALUES (?, ?, ?, ?)
  `;
  const [result] = await pool.query(query, [userId, tokenHash, expiresAt, userAgent]);
  return result.insertId;
}

/**
 * Finds an active (unexpired) session by SHA-256 token hash.
 * Comparison uses UTC_TIMESTAMP() guaranteed by connection pool time_zone setting.
 *
 * @param {string} tokenHash
 * @returns {Promise<object|null>}
 */
async function findActiveSessionByHash(tokenHash) {
  const query = `
    SELECT session_id, user_id, token_hash, expires_at, user_agent
    FROM sessions
    WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP()
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [tokenHash]);
  return rows[0] || null;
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
  const [result] = await pool.query(query, [tokenHash]);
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
  const [result] = await pool.query(query, [sessionId]);
  return result.affectedRows;
}

/**
 * Cleans up expired sessions for a specific user.
 *
 * @param {number} userId
 * @returns {Promise<number>} Number of deleted rows
 */
async function deleteExpiredSessionsByUserId(userId) {
  const query = `
    DELETE FROM sessions
    WHERE user_id = ? AND expires_at <= UTC_TIMESTAMP()
  `;
  const [result] = await pool.query(query, [userId]);
  return result.affectedRows;
}

/**
 * Deletes all sessions for a specific user (used when deactivating account).
 *
 * @param {number} userId
 * @returns {Promise<number>} Number of deleted rows
 */
async function deleteAllSessionsByUserId(userId) {
  const query = `
    DELETE FROM sessions
    WHERE user_id = ?
  `;
  const [result] = await pool.query(query, [userId]);
  return result.affectedRows;
}

module.exports = {
  createSession,
  findActiveSessionByHash,
  deleteSessionByHash,
  deleteSessionById,
  deleteExpiredSessionsByUserId,
  deleteAllSessionsByUserId,
};
