'use strict';

/**
 * repositories/category.repository.js
 * Parameterized database queries for categories table.
 */

const pool = require('../db/pool');

/**
 * Finds all document categories.
 *
 * @returns {Promise<Array<object>>}
 */
async function findAll() {
  const query = `
    SELECT
      category_id,
      category_name,
      description,
      created_at,
      updated_at
    FROM categories
    ORDER BY category_id ASC
  `;
  const [rows] = await pool.query(query);
  return rows;
}

/**
 * Finds a single category by ID.
 *
 * @param {number} categoryId
 * @returns {Promise<object|null>}
 */
async function findById(categoryId) {
  const query = `
    SELECT
      category_id,
      category_name,
      description,
      created_at,
      updated_at
    FROM categories
    WHERE category_id = ?
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [categoryId]);
  return rows[0] || null;
}

module.exports = {
  findAll,
  findById,
};
