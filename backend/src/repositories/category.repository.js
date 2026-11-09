'use strict';

/**
 * repositories/category.repository.js
 * Parameterized database queries for categories table.
 */

const pool = require('../db/pool');

/**
 * Finds all document categories with associated document count.
 *
 * @param {import('mysql2/promise').Connection|null} [connection=null]
 * @returns {Promise<Array<object>>}
 */
async function findAll(connection = null) {
  const db = connection || pool;
  const query = `
    SELECT
      c.category_id,
      c.category_name,
      c.description,
      c.created_at,
      c.updated_at,
      CAST(COUNT(d.document_id) AS UNSIGNED) AS document_count
    FROM categories c
    LEFT JOIN documents d ON c.category_id = d.category_id AND d.deleted_at IS NULL
    GROUP BY c.category_id
    ORDER BY c.category_id ASC
  `;
  const [rows] = await db.query(query);
  return rows;
}

/**
 * Finds a single category by ID with associated active document count.
 *
 * @param {number} categoryId
 * @param {import('mysql2/promise').Connection|null} [connection=null]
 * @returns {Promise<object|null>}
 */
async function findById(categoryId, connection = null) {
  const db = connection || pool;
  const query = `
    SELECT
      c.category_id,
      c.category_name,
      c.description,
      c.created_at,
      c.updated_at,
      CAST(COUNT(d.document_id) AS UNSIGNED) AS document_count
    FROM categories c
    LEFT JOIN documents d ON c.category_id = d.category_id AND d.deleted_at IS NULL
    WHERE c.category_id = ?
    GROUP BY c.category_id
    LIMIT 1
  `;
  const [rows] = await db.query(query, [categoryId]);
  return rows[0] || null;
}

/**
 * Finds a category by name (case-insensitive) for duplicate checks.
 *
 * @param {string} categoryName
 * @param {import('mysql2/promise').Connection|null} [connection=null]
 * @returns {Promise<object|null>}
 */
async function findByName(categoryName, connection = null) {
  const db = connection || pool;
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
  const [rows] = await db.query(query, [categoryName]);
  return rows[0] || null;
}

/**
 * Counts all documents linked to a category (both active and soft-deleted).
 *
 * NOTE (Rule D-04): This query intentionally counts ALL documents without
 * filtering `deleted_at IS NULL`. It protects categories referenced by any
 * document from deletion, preventing orphaned foreign keys upon restoration.
 *
 * @param {number} categoryId
 * @param {import('mysql2/promise').Connection|null} [connection=null]
 * @returns {Promise<number>}
 */
async function countDocumentsByCategoryId(categoryId, connection = null) {
  const db = connection || pool;
  const query = `
    SELECT COUNT(*) AS count
    FROM documents
    WHERE category_id = ?
  `;
  const [rows] = await db.query(query, [categoryId]);
  return rows[0]?.count || 0;
}

/**
 * Creates a new category.
 *
 * @param {object} data
 * @param {string} data.category_name
 * @param {string|null} [data.description]
 * @param {import('mysql2/promise').Connection|null} [connection=null]
 * @returns {Promise<number>} inserted category_id
 */
async function create({ category_name, description = null }, connection = null) {
  const db = connection || pool;
  const query = `
    INSERT INTO categories (category_name, description)
    VALUES (?, ?)
  `;
  const [result] = await db.query(query, [category_name.trim(), description]);
  return result.insertId;
}

/**
 * Updates an existing category.
 *
 * @param {number} categoryId
 * @param {object} data
 * @param {string} data.category_name
 * @param {string|null} [data.description]
 * @param {import('mysql2/promise').Connection|null} [connection=null]
 * @returns {Promise<boolean>}
 */
async function update(categoryId, { category_name, description = null }, connection = null) {
  const db = connection || pool;
  const query = `
    UPDATE categories
    SET category_name = ?, description = ?
    WHERE category_id = ?
  `;
  const [result] = await db.query(query, [category_name.trim(), description, categoryId]);
  return result.affectedRows > 0;
}

/**
 * Deletes a category by ID.
 *
 * @param {number} categoryId
 * @param {import('mysql2/promise').Connection|null} [connection=null]
 * @returns {Promise<boolean>}
 */
async function deleteById(categoryId, connection = null) {
  const db = connection || pool;
  const query = `
    DELETE FROM categories
    WHERE category_id = ?
  `;
  const [result] = await db.query(query, [categoryId]);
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
