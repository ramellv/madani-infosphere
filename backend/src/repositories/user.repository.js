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

module.exports = {
  findByEmail,
  findById,
  toSafeUser,
};
