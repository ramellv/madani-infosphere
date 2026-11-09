'use strict';

/**
 * repositories/tag.repository.js
 * Parameterized database queries for tags table.
 */

const pool = require('../db/pool');

/**
 * Finds all tags with associated document count.
 *
 * @param {import('mysql2/promise').Connection|null} [connection=null]
 * @returns {Promise<Array<object>>}
 */
async function findAll(connection = null) {
  const db = connection || pool;
  const query = `
    SELECT
      t.tag_id,
      t.tag_name,
      t.created_at,
      t.updated_at,
      CAST(COUNT(d.document_id) AS UNSIGNED) AS document_count
    FROM tags t
    LEFT JOIN document_tags dt ON t.tag_id = dt.tag_id
    LEFT JOIN documents d ON dt.document_id = d.document_id AND d.deleted_at IS NULL
    GROUP BY t.tag_id
    ORDER BY t.tag_name ASC
  `;
  const [rows] = await db.query(query);
  return rows;
}

/**
 * Finds a single tag by ID with associated active document count.
 *
 * @param {number} tagId
 * @param {import('mysql2/promise').Connection|null} [connection=null]
 * @returns {Promise<object|null>}
 */
async function findById(tagId, connection = null) {
  const db = connection || pool;
  const query = `
    SELECT
      t.tag_id,
      t.tag_name,
      t.created_at,
      t.updated_at,
      CAST(COUNT(d.document_id) AS UNSIGNED) AS document_count
    FROM tags t
    LEFT JOIN document_tags dt ON t.tag_id = dt.tag_id
    LEFT JOIN documents d ON dt.document_id = d.document_id AND d.deleted_at IS NULL
    WHERE t.tag_id = ?
    GROUP BY t.tag_id
    LIMIT 1
  `;
  const [rows] = await db.query(query, [tagId]);
  return rows[0] || null;
}

/**
 * Finds a tag by name (case-insensitive) for duplicate checks.
 *
 * @param {string} tagName
 * @param {import('mysql2/promise').Connection|null} [connection=null]
 * @returns {Promise<object|null>}
 */
async function findByName(tagName, connection = null) {
  const db = connection || pool;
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
  const [rows] = await db.query(query, [tagName]);
  return rows[0] || null;
}

/**
 * Counts all documents currently tagged with this tag (both active and soft-deleted).
 *
 * NOTE (Rule D-04): This query intentionally counts all document_tags junction rows
 * without filtering deleted documents. It protects tags referenced by any document
 * from deletion, preventing orphaned tag associations upon document restoration.
 *
 * @param {number} tagId
 * @param {import('mysql2/promise').Connection|null} [connection=null]
 * @returns {Promise<number>}
 */
async function countDocumentsByTagId(tagId, connection = null) {
  const db = connection || pool;
  const query = `
    SELECT COUNT(*) AS count
    FROM document_tags
    WHERE tag_id = ?
  `;
  const [rows] = await db.query(query, [tagId]);
  return rows[0]?.count || 0;
}

/**
 * Creates a new tag.
 *
 * @param {object} data
 * @param {string} data.tag_name
 * @param {import('mysql2/promise').Connection|null} [connection=null]
 * @returns {Promise<number>} inserted tag_id
 */
async function create({ tag_name }, connection = null) {
  const db = connection || pool;
  const query = `
    INSERT INTO tags (tag_name)
    VALUES (?)
  `;
  const [result] = await db.query(query, [tag_name.trim()]);
  return result.insertId;
}

/**
 * Updates an existing tag name.
 *
 * @param {number} tagId
 * @param {object} data
 * @param {string} data.tag_name
 * @param {import('mysql2/promise').Connection|null} [connection=null]
 * @returns {Promise<boolean>}
 */
async function update(tagId, { tag_name }, connection = null) {
  const db = connection || pool;
  const query = `
    UPDATE tags
    SET tag_name = ?
    WHERE tag_id = ?
  `;
  const [result] = await db.query(query, [tag_name.trim(), tagId]);
  return result.affectedRows > 0;
}

/**
 * Deletes a tag by ID.
 *
 * @param {number} tagId
 * @param {import('mysql2/promise').Connection|null} [connection=null]
 * @returns {Promise<boolean>}
 */
async function deleteById(tagId, connection = null) {
  const db = connection || pool;
  const query = `
    DELETE FROM tags
    WHERE tag_id = ?
  `;
  const [result] = await db.query(query, [tagId]);
  return result.affectedRows > 0;
}

/**
 * Finds tags matching a list of IDs.
 *
 * @param {Array<number>} tagIds
 * @param {import('mysql2/promise').Connection|null} [connection=null]
 * @returns {Promise<Array<object>>}
 */
async function findByIds(tagIds, connection = null) {
  if (!tagIds || tagIds.length === 0) {
    return [];
  }
  const db = connection || pool;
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
  const [rows] = await db.query(query, tagIds);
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
