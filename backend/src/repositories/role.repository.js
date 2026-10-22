'use strict';

/**
 * repositories/role.repository.js
 * Parameterized database queries for roles table (Module 5B).
 */

const pool = require('../db/pool');

/**
 * Finds all system roles.
 *
 * @returns {Promise<Array<object>>}
 */
async function findAll() {
  const query = `
    SELECT
      role_id,
      role_name,
      description,
      created_at,
      updated_at
    FROM roles
    ORDER BY role_id ASC
  `;
  const [rows] = await pool.query(query);
  return rows;
}

/**
 * Finds a single role by ID.
 *
 * @param {number} roleId
 * @returns {Promise<object|null>}
 */
async function findById(roleId) {
  const query = `
    SELECT
      role_id,
      role_name,
      description,
      created_at,
      updated_at
    FROM roles
    WHERE role_id = ?
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [roleId]);
  return rows[0] || null;
}

module.exports = {
  findAll,
  findById,
};
