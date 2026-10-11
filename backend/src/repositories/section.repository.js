'use strict';

/**
 * repositories/section.repository.js
 * Parameterized database queries for sections table.
 */

const pool = require('../db/pool');

/**
 * Finds sections filtered by module.
 *
 * @param {string} [moduleName]
 * @returns {Promise<Array<object>>}
 */
async function findByModule(moduleName) {
  let query = `
    SELECT
      section_id,
      section_name,
      description,
      module,
      created_at,
      updated_at
    FROM sections
  `;
  const params = [];

  if (moduleName) {
    query += ' WHERE module = ?';
    params.push(moduleName);
  }

  query += ' ORDER BY section_id ASC';

  const [rows] = await pool.query(query, params);
  return rows;
}

/**
 * Finds a single section by ID.
 *
 * @param {number} sectionId
 * @returns {Promise<object|null>}
 */
async function findById(sectionId) {
  const query = `
    SELECT
      section_id,
      section_name,
      description,
      module,
      created_at,
      updated_at
    FROM sections
    WHERE section_id = ?
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [sectionId]);
  return rows[0] || null;
}

module.exports = {
  findByModule,
  findById,
};
