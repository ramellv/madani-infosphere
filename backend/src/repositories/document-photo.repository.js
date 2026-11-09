'use strict';

/**
 * repositories/document-photo.repository.js
 * Parameterized database queries for the document_photos table (Tahap 3B.2).
 *
 * Rules:
 * - Table: document_photos
 * - Columns: photo_id, document_id, file_path, file_name, file_type, file_size, created_at
 * - Supports caller-provided transaction connection across all methods
 * - Parameterized queries only (no SQL interpolation)
 */

const pool = require('../db/pool');

/**
 * Maps raw database document_photo row to clean standardized contract.
 *
 * @param {object|null} row
 * @returns {object|null}
 */
function toDocumentPhotoObject(row) {
  if (!row) return null;

  return {
    photo_id: Number(row.photo_id),
    document_id: Number(row.document_id),
    file_path: row.file_path,
    file_name: row.file_name,
    file_type: row.file_type,
    file_size: Number(row.file_size),
    created_at: row.created_at,
  };
}

/**
 * Finds all photos belonging to a document, ordered by photo_id ASC.
 *
 * @param {number} documentId
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<Array<object>>}
 */
async function findByDocumentId(documentId, connection) {
  const db = connection || pool;
  const query = `
    SELECT
      photo_id,
      document_id,
      file_path,
      file_name,
      file_type,
      file_size,
      created_at
    FROM document_photos
    WHERE document_id = ?
    ORDER BY photo_id ASC
  `;
  const [rows] = await db.query(query, [documentId]);
  return rows.map(toDocumentPhotoObject);
}

/**
 * Finds a single photo by photo_id, optionally ensuring it belongs to a specific document_id.
 *
 * @param {number} photoId
 * @param {number} [documentId] Optional document ID constraint
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<object|null>}
 */
async function findById(photoId, documentId, connection) {
  const db = connection || pool;
  let query = `
    SELECT
      photo_id,
      document_id,
      file_path,
      file_name,
      file_type,
      file_size,
      created_at
    FROM document_photos
    WHERE photo_id = ?
  `;
  const params = [photoId];

  if (documentId !== undefined && documentId !== null) {
    query += ' AND document_id = ?';
    params.push(documentId);
  }

  query += ' LIMIT 1';

  const [rows] = await db.query(query, params);
  return rows.length > 0 ? toDocumentPhotoObject(rows[0]) : null;
}

/**
 * Counts how many photos currently belong to a document.
 *
 * @param {number} documentId
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<number>}
 */
async function countByDocumentId(documentId, connection) {
  const db = connection || pool;
  const query = `
    SELECT COUNT(*) AS total
    FROM document_photos
    WHERE document_id = ?
  `;
  const [rows] = await db.query(query, [documentId]);
  return Number(rows[0]?.total || 0);
}

/**
 * Inserts a single photo record into document_photos.
 *
 * @param {object} photoData
 * @param {number} photoData.document_id
 * @param {string} photoData.file_path
 * @param {string} photoData.file_name
 * @param {string} photoData.file_type
 * @param {number} photoData.file_size
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<number>} Inserted photo_id
 */
async function create(photoData, connection) {
  const db = connection || pool;
  const query = `
    INSERT INTO document_photos (
      document_id,
      file_path,
      file_name,
      file_type,
      file_size
    ) VALUES (?, ?, ?, ?, ?)
  `;
  const params = [
    photoData.document_id,
    photoData.file_path,
    photoData.file_name,
    photoData.file_type,
    photoData.file_size,
  ];
  const [result] = await db.query(query, params);
  return result.insertId;
}

/**
 * Bulk inserts multiple photo records into document_photos.
 *
 * @param {Array<object>} photosData Array of photo objects
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<object>} MySQL query result
 */
async function createBulk(photosData, connection) {
  if (!Array.isArray(photosData) || photosData.length === 0) {
    return { affectedRows: 0, insertId: 0 };
  }

  const db = connection || pool;
  const values = photosData.map((p) => [
    p.document_id,
    p.file_path,
    p.file_name,
    p.file_type,
    p.file_size,
  ]);

  const query = `
    INSERT INTO document_photos (
      document_id,
      file_path,
      file_name,
      file_type,
      file_size
    ) VALUES ?
  `;
  const [result] = await db.query(query, [values]);
  return result;
}

/**
 * Deletes a single photo record by photo_id.
 *
 * @param {number} photoId
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<boolean>} True if row was deleted
 */
async function deleteById(photoId, connection) {
  const db = connection || pool;
  const query = 'DELETE FROM document_photos WHERE photo_id = ?';
  const [result] = await db.query(query, [photoId]);
  return result.affectedRows > 0;
}

/**
 * Deletes all photos belonging to a document.
 *
 * @param {number} documentId
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<number>} Number of deleted rows
 */
async function deleteByDocumentId(documentId, connection) {
  const db = connection || pool;
  const query = 'DELETE FROM document_photos WHERE document_id = ?';
  const [result] = await db.query(query, [documentId]);
  return result.affectedRows;
}

/**
 * Counts how many other photo records reference the exact same file_path.
 *
 * @param {string} filePath
 * @param {number} [excludePhotoId] Optional photo_id to exclude from count
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<number>}
 */
async function countByFilePath(filePath, excludePhotoId, connection) {
  const db = connection || pool;
  let query = 'SELECT COUNT(*) AS total FROM document_photos WHERE file_path = ?';
  const params = [filePath];

  if (excludePhotoId !== undefined && excludePhotoId !== null) {
    query += ' AND photo_id != ?';
    params.push(excludePhotoId);
  }

  const [rows] = await db.query(query, params);
  return Number(rows[0]?.total || 0);
}

module.exports = {
  toDocumentPhotoObject,
  findByDocumentId,
  findById,
  countByDocumentId,
  create,
  createBulk,
  deleteById,
  deleteByDocumentId,
  countByFilePath,
};

