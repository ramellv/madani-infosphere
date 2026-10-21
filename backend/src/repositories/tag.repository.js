'use strict';

/**
 * repositories/tag.repository.js
 * Parameterized database queries for tags table.
 */

const pool = require('../db/pool');

/**
 * Finds all tags with associated document count.
 *
 * @returns {Promise<Array<object>>}
 */
async function findAll() {
  const query = `
    SELECT
      t.tag_id,
      t.tag_name,
      t.created_at,
      t.updated_at,
      CAST(COUNT(dt.document_id) AS UNSIGNED) AS document_count
    FROM tags t
    LEFT JOIN document_tags dt ON t.tag_id = dt.tag_id
    GROUP BY t.tag_id
    ORDER BY t.tag_name ASC
  `;
  const [rows] = await pool.query(query);
  return rows;
}

/**
 * Finds a single tag by ID with associated document count.
 *
 * @param {number} tagId
 * @returns {Promise<object|null>}
 */
async function findById(tagId) {
  const query = `
    SELECT
      t.tag_id,
      t.tag_name,
      t.created_at,
      t.updated_at,
      CAST(COUNT(dt.document_id) AS UNSIGNED) AS document_count
    FROM tags t
    LEFT JOIN document_tags dt ON t.tag_id = dt.tag_id
    WHERE t.tag_id = ?
    GROUP BY t.tag_id
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [tagId]);
  return rows[0] || null;
}

/**
 * Finds a tag by name (case-insensitive) for duplicate checks.
 *
 * @param {string} tagName
 * @returns {Promise<object|null>}
 */
async function findByName(tagName) {
  const query = `
    SELECT
      tag_id,
      tag_name,
      created_at,
      updated_at
    FROM tags
    WHERE LOWER(TRIM(tag_name)) = LOWER(TRIM(?))
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [tagName]);
  return rows[0] || null;
}

/**
 * Counts documents currently tagged with this tag.
 *
 * @param {number} tagId
 * @returns {Promise<number>}
 */
async function countDocumentsByTagId(tagId) {
  const query = `
    SELECT COUNT(*) AS count
    FROM document_tags
    WHERE tag_id = ?
  `;
  const [rows] = await pool.query(query, [tagId]);
  return rows[0]?.count || 0;
}

/**
 * Creates a new tag.
 *
 * @param {object} data
 * @param {string} data.tag_name
 * @returns {Promise<number>} inserted tag_id
 */
async function create({ tag_name }) {
  const query = `
    INSERT INTO tags (tag_name)
    VALUES (?)
  `;
  const [result] = await pool.query(query, [tag_name.trim()]);
  return result.insertId;
}

/**
 * Updates an existing tag name.
 *
 * @param {number} tagId
 * @param {object} data
 * @param {string} data.tag_name
 * @returns {Promise<boolean>}
 */
async function update(tagId, { tag_name }) {
  const query = `
    UPDATE tags
    SET tag_name = ?
    WHERE tag_id = ?
  `;
  const [result] = await pool.query(query, [tag_name.trim(), tagId]);
  return result.affectedRows > 0;
}

/**
 * Deletes a tag by ID.
 *
 * @param {number} tagId
 * @returns {Promise<boolean>}
 */
async function deleteById(tagId) {
  const query = `
    DELETE FROM tags
    WHERE tag_id = ?
  `;
  const [result] = await pool.query(query, [tagId]);
  return result.affectedRows > 0;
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
  findById,
  findByName,
  countDocumentsByTagId,
  create,
  update,
  deleteById,
  findByIds,
};
