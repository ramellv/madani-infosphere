'use strict';

/**
 * repositories/tag.repository.js
 * Parameterized database queries for tags table.
 */

const pool = require('../db/pool');

/**
 * Finds all tags.
 *
 * @returns {Promise<Array<object>>}
 */
async function findAll() {
  const query = `
    SELECT
      tag_id,
      tag_name,
      created_at,
      updated_at
    FROM tags
    ORDER BY tag_name ASC
  `;
  const [rows] = await pool.query(query);
  return rows;
}

/**
 * Finds tags matching a list of IDs.
 *
 * @param {Array<number>} tagIds
 * @returns {Promise<Array<object>>}
 */
async function findByIds(tagIds) {
  if (!tagIds || tagIds.length === 0) {
    return [];
  }
  const placeholders = tagIds.map(() => '?').join(', ');
  const query = `
    SELECT
      tag_id,
      tag_name,
      created_at,
      updated_at
    FROM tags
    WHERE tag_id IN (${placeholders})
  `;
  const [rows] = await pool.query(query, tagIds);
  return rows;
}

module.exports = {
  findAll,
  findByIds,
};
