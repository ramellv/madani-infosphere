'use strict';

/**
 * repositories/category.repository.js
 * Parameterized database queries for categories table.
 */

const pool = require('../db/pool');

/**
 * Finds all document categories with associated document count.
 *
 * @returns {Promise<Array<object>>}
 */
async function findAll() {
  const query = `
    SELECT
      c.category_id,
      c.category_name,
      c.description,
      c.created_at,
      c.updated_at,
      CAST(COUNT(d.document_id) AS UNSIGNED) AS document_count
    FROM categories c
    LEFT JOIN documents d ON c.category_id = d.category_id
    GROUP BY c.category_id
    ORDER BY c.category_id ASC
  `;
  const [rows] = await pool.query(query);
  return rows;
}

/**
 * Finds a single category by ID with associated document count.
 *
 * @param {number} categoryId
 * @returns {Promise<object|null>}
 */
async function findById(categoryId) {
  const query = `
    SELECT
      c.category_id,
      c.category_name,
      c.description,
      c.created_at,
      c.updated_at,
      CAST(COUNT(d.document_id) AS UNSIGNED) AS document_count
    FROM categories c
    LEFT JOIN documents d ON c.category_id = d.category_id
    WHERE c.category_id = ?
    GROUP BY c.category_id
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [categoryId]);
  return rows[0] || null;
}

/**
 * Finds a category by name (case-insensitive) for duplicate checks.
 *
 * @param {string} categoryName
 * @returns {Promise<object|null>}
 */
async function findByName(categoryName) {
  const query = `
    SELECT
      category_id,
      category_name,
      description,
      created_at,
      updated_at
    FROM categories
    WHERE LOWER(TRIM(category_name)) = LOWER(TRIM(?))
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [categoryName]);
  return rows[0] || null;
}

/**
 * Counts documents linked to a category.
 *
 * @param {number} categoryId
 * @returns {Promise<number>}
 */
async function countDocumentsByCategoryId(categoryId) {
  const query = `
    SELECT COUNT(*) AS count
    FROM documents
    WHERE category_id = ?
  `;
  const [rows] = await pool.query(query, [categoryId]);
  return rows[0]?.count || 0;
}

/**
 * Creates a new category.
 *
 * @param {object} data
 * @param {string} data.category_name
 * @param {string|null} [data.description]
 * @returns {Promise<number>} inserted category_id
 */
async function create({ category_name, description = null }) {
  const query = `
    INSERT INTO categories (category_name, description)
    VALUES (?, ?)
  `;
  const [result] = await pool.query(query, [category_name.trim(), description]);
  return result.insertId;
}

/**
 * Updates an existing category.
 *
 * @param {number} categoryId
 * @param {object} data
 * @param {string} data.category_name
 * @param {string|null} [data.description]
 * @returns {Promise<boolean>}
 */
async function update(categoryId, { category_name, description = null }) {
  const query = `
    UPDATE categories
    SET category_name = ?, description = ?
    WHERE category_id = ?
  `;
  const [result] = await pool.query(query, [category_name.trim(), description, categoryId]);
  return result.affectedRows > 0;
}

/**
 * Deletes a category by ID.
 *
 * @param {number} categoryId
 * @returns {Promise<boolean>}
 */
async function deleteById(categoryId) {
  const query = `
    DELETE FROM categories
    WHERE category_id = ?
  `;
  const [result] = await pool.query(query, [categoryId]);
  return result.affectedRows > 0;
}

module.exports = {
  findAll,
  findById,
  findByName,
  countDocumentsByCategoryId,
  create,
  update,
  deleteById,
};
