'use strict';

/**
 * repositories/user.repository.js
 * Parameterized database queries for users table.
 */

const pool = require('../db/pool');

/**
 * Maps raw database user row to the safe user object contract.
 *
 * @param {object} row
 * @returns {object}
 */
function toSafeUser(row) {
  if (!row) return null;
  return {
    user_id: row.user_id,
    full_name: row.full_name,
    email: row.email,
    role: {
      role_id: row.role_id,
      role_name: row.role_name,
    },
    division: {
      division_id: row.division_id,
      division_name: row.division_name,
    },
  };
}

/**
 * Finds user by email with role and division details.
 *
 * @param {string} email
 * @returns {Promise<object|null>}
 */
async function findByEmail(email) {
  const query = `
    SELECT 
      u.user_id,
      u.division_id,
      u.role_id,
      u.full_name,
      u.email,
      u.hashed_password,
      u.is_active,
      r.role_name,
      d.division_name
    FROM users u
    JOIN roles r ON u.role_id = r.role_id
    JOIN divisions d ON u.division_id = d.division_id
    WHERE u.email = ?
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [email]);
  return rows[0] || null;
}

/**
 * Finds user by ID with role and division details.
 * Does not select hashed_password.
 *
 * @param {number} userId
 * @returns {Promise<object|null>}
 */
async function findById(userId) {
  const query = `
    SELECT 
      u.user_id,
      u.division_id,
      u.role_id,
      u.full_name,
      u.email,
      u.is_active,
      r.role_name,
      d.division_name,
      d.section_id
    FROM users u
    JOIN roles r ON u.role_id = r.role_id
    JOIN divisions d ON u.division_id = d.division_id
    WHERE u.user_id = ?
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [userId]);
  return rows[0] || null;
}

/**
 * Finds all users with role, division, and uploaded document count.
 * Never selects or returns hashed_password.
 *
 * @returns {Promise<Array<object>>}
 */
async function findAll() {
  const query = `
    SELECT
      u.user_id,
      u.division_id,
      u.role_id,
      u.full_name,
      u.email,
      u.is_active,
      u.created_at,
      u.updated_at,
      r.role_name,
      d.division_name,
      CAST(COUNT(doc.document_id) AS UNSIGNED) AS document_count
    FROM users u
    JOIN roles r ON u.role_id = r.role_id
    JOIN divisions d ON u.division_id = d.division_id
    LEFT JOIN documents doc ON u.user_id = doc.user_id AND doc.deleted_at IS NULL
    GROUP BY u.user_id
    ORDER BY u.user_id ASC
  `;
  const [rows] = await pool.query(query);
  return rows.map((row) => ({
    user_id: row.user_id,
    full_name: row.full_name,
    email: row.email,
    is_active: Boolean(row.is_active),
    division_id: row.division_id,
    division_name: row.division_name,
    role_id: row.role_id,
    role_name: row.role_name,
    division: {
      division_id: row.division_id,
      division_name: row.division_name,
    },
    role: {
      role_id: row.role_id,
      role_name: row.role_name,
    },
    document_count: Number(row.document_count || 0),
    created_at: row.created_at,
    updated_at: row.updated_at,
  }));
}

/**
 * Finds user by ID with role, division, and uploaded document count.
 * Never selects or returns hashed_password.
 *
 * @param {number} userId
 * @returns {Promise<object|null>}
 */
async function findByIdWithDetails(userId) {
  const query = `
    SELECT
      u.user_id,
      u.division_id,
      u.role_id,
      u.full_name,
      u.email,
      u.is_active,
      u.created_at,
      u.updated_at,
      r.role_name,
      d.division_name,
      CAST(COUNT(doc.document_id) AS UNSIGNED) AS document_count
    FROM users u
    JOIN roles r ON u.role_id = r.role_id
    JOIN divisions d ON u.division_id = d.division_id
    LEFT JOIN documents doc ON u.user_id = doc.user_id AND doc.deleted_at IS NULL
    WHERE u.user_id = ?
    GROUP BY u.user_id
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [userId]);
  if (!rows[0]) return null;
  const row = rows[0];
  return {
    user_id: row.user_id,
    full_name: row.full_name,
    email: row.email,
    is_active: Boolean(row.is_active),
    division_id: row.division_id,
    division_name: row.division_name,
    role_id: row.role_id,
    role_name: row.role_name,
    division: {
      division_id: row.division_id,
      division_name: row.division_name,
    },
    role: {
      role_id: row.role_id,
      role_name: row.role_name,
    },
    document_count: Number(row.document_count || 0),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * Acquires an exclusive row-level lock (`FOR UPDATE`) on a specific role row in `roles`.
 * Used as the first lock in user role/status mutation transactions to serialize concurrent
 * Super Admin mutations in deterministic order without deadlocks.
 *
 * @param {number} roleId
 * @param {import('mysql2/promise').PoolConnection} connection
 * @returns {Promise<{ role_id: number, role_name: string }|null>}
 */
async function lockRoleById(roleId, connection) {
  const db = connection || pool;
  const query = `
    SELECT
      role_id,
      role_name
    FROM roles
    WHERE role_id = ?
    LIMIT 1
    FOR UPDATE
  `;
  const [rows] = await db.query(query, [roleId]);
  return rows[0] || null;
}

/**
 * Finds and locks a user row by ID (`FOR UPDATE`) within a transaction.
 * Never selects hashed_password.
 *
 * @param {number} userId
 * @param {import('mysql2/promise').PoolConnection} connection
 * @returns {Promise<object|null>}
 */
async function findByIdForUpdate(userId, connection) {
  const db = connection || pool;
  const query = `
    SELECT
      user_id,
      division_id,
      role_id,
      full_name,
      email,
      is_active
    FROM users
    WHERE user_id = ?
    LIMIT 1
    FOR UPDATE
  `;
  const [rows] = await db.query(query, [userId]);
  return rows[0] || null;
}

/**
 * Finds minimal authentication credential fields (`user_id`, `division_id`, `role_id`,
 * `is_active`, `hashed_password`) by `user_id` strictly for internal password verification.
 * Supports optional `FOR UPDATE` locking inside an active transaction.
 * Never expose the returned `hashed_password` outside the calling auth/account service.
 *
 * @param {number} userId
 * @param {import('mysql2/promise').PoolConnection|null} [connection=null]
 * @param {object} [options]
 * @param {boolean} [options.forUpdate=false]
 * @returns {Promise<object|null>}
 */
async function findAuthCredentialsById(
  userId,
  connection = null,
  { forUpdate = false } = {}
) {
  const db = connection || pool;
  const lockClause = forUpdate ? '\n    FOR UPDATE' : '';
  const query = `
    SELECT
      user_id,
      division_id,
      role_id,
      is_active,
      hashed_password
    FROM users
    WHERE user_id = ?
    LIMIT 1${lockClause}
  `;
  const [rows] = await db.query(query, [userId]);
  return rows[0] || null;
}

/**
 * Locks all currently active user rows holding a given role_id (`FOR UPDATE`)
 * in deterministic ascending `user_id` order and returns their numeric user_ids.
 *
 * @param {number} roleId
 * @param {import('mysql2/promise').PoolConnection} connection
 * @returns {Promise<Array<number>>}
 */
async function lockActiveUserIdsByRole(roleId, connection) {
  const db = connection || pool;
  const query = `
    SELECT user_id
    FROM users
    WHERE role_id = ?
      AND is_active = 1
    ORDER BY user_id ASC
    FOR UPDATE
  `;
  const [rows] = await db.query(query, [roleId]);
  return rows.map((row) => Number(row.user_id));
}

/**
 * Creates a new user record.
 *
 * @param {object} params
 * @param {string} params.full_name
 * @param {string} params.email
 * @param {number} params.division_id
 * @param {number} params.role_id
 * @param {string} params.hashed_password
 * @param {number|boolean} [params.is_active=1]
 * @param {import('mysql2/promise').PoolConnection|null} [connection=null]
 * @returns {Promise<number>} Inserted user_id
 */
async function create(
  { full_name, email, division_id, role_id, hashed_password, is_active = 1 },
  connection = null
) {
  const db = connection || pool;
  const query = `
    INSERT INTO users (full_name, email, division_id, role_id, hashed_password, is_active)
    VALUES (?, ?, ?, ?, ?, ?)
  `;
  const [result] = await db.query(query, [
    full_name.trim(),
    email.trim().toLowerCase(),
    division_id,
    role_id,
    hashed_password,
    is_active ? 1 : 0,
  ]);
  return result.insertId;
}

/**
 * Updates full_name, division_id, and role_id of a user.
 * Never modifies hashed_password.
 *
 * @param {number} userId
 * @param {object} params
 * @param {string} params.full_name
 * @param {number} params.division_id
 * @param {number} params.role_id
 * @param {import('mysql2/promise').PoolConnection|null} [connection=null]
 * @returns {Promise<boolean>}
 */
async function update(userId, { full_name, division_id, role_id }, connection = null) {
  const db = connection || pool;
  const query = `
    UPDATE users
    SET full_name = ?, division_id = ?, role_id = ?
    WHERE user_id = ?
  `;
  const [result] = await db.query(query, [
    full_name.trim(),
    division_id,
    role_id,
    userId,
  ]);
  return result.affectedRows > 0;
}

/**
 * Updates active status (is_active) of a user.
 * Never modifies hashed_password.
 *
 * @param {number} userId
 * @param {boolean|number} isActive
 * @param {import('mysql2/promise').PoolConnection|null} [connection=null]
 * @returns {Promise<boolean>}
 */
async function updateStatus(userId, isActive, connection = null) {
  const db = connection || pool;
  const query = `
    UPDATE users
    SET is_active = ?
    WHERE user_id = ?
  `;
  const [result] = await db.query(query, [isActive ? 1 : 0, userId]);
  return result.affectedRows > 0;
}

/**
 * Updates hashed_password of a user (password reset).
 *
 * @param {number} userId
 * @param {string} hashedPassword
 * @param {import('mysql2/promise').PoolConnection|null} [connection=null]
 * @returns {Promise<boolean>}
 */
async function updatePassword(userId, hashedPassword, connection = null) {
  const db = connection || pool;
  const query = `
    UPDATE users
    SET hashed_password = ?
    WHERE user_id = ?
  `;
  const [result] = await db.query(query, [hashedPassword, userId]);
  return result.affectedRows > 0;
}

/**
 * Deletes a user by ID (for automated test cleanup).
 *
 * @param {number} userId
 * @returns {Promise<boolean>}
 */
async function deleteById(userId) {
  const query = `
    DELETE FROM users
    WHERE user_id = ?
  `;
  const [result] = await pool.query(query, [userId]);
  return result.affectedRows > 0;
}

module.exports = {
  findByEmail,
  findById,
  findByIdWithDetails,
  findByIdForUpdate,
  findAuthCredentialsById,
  lockRoleById,
  lockActiveUserIdsByRole,
  findAll,
  create,
  update,
  updateStatus,
  updatePassword,
  deleteById,
  toSafeUser,
};
