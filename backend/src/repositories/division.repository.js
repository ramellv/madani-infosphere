'use strict';

/**
 * repositories/division.repository.js
 * Parameterized database queries for divisions table (Module 5B).
 */

const pool = require('../db/pool');

/**
 * Finds all organizational divisions with linked program section details.
 *
 * @returns {Promise<Array<object>>}
 */
async function findAll() {
  const query = `
    SELECT
      d.division_id,
      d.division_name,
      d.section_id,
      s.section_name,
      d.created_at,
      d.updated_at
    FROM divisions d
    LEFT JOIN sections s ON d.section_id = s.section_id
    ORDER BY d.division_id ASC
  `;
  const [rows] = await pool.query(query);
  return rows;
}

/**
 * Finds a single division by ID with linked section details.
 *
 * @param {number} divisionId
 * @returns {Promise<object|null>}
 */
async function findById(divisionId) {
  const query = `
    SELECT
      d.division_id,
      d.division_name,
      d.section_id,
      s.section_name,
      d.created_at,
      d.updated_at
    FROM divisions d
    LEFT JOIN sections s ON d.section_id = s.section_id
    WHERE d.division_id = ?
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [divisionId]);
  return rows[0] || null;
}

module.exports = {
  findAll,
  findById,
};
