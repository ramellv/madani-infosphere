'use strict';

/**
 * repositories/meeting-document.repository.js
 * Parameterized database queries and transaction operations for Weekly Meeting Documents.
 */

const pool = require('../db/pool');

/**
 * Maps raw database row to clean Meeting Document DTO.
 *
 * @param {object} row
 * @returns {object}
 */
function toDocumentObject(row) {
  if (!row) return null;
  return {
    document_id: row.document_id,
    meeting_id: row.meeting_id,
    file_name: row.file_name,
    file_type: row.file_type,
    file_size: Number(row.file_size),
    created_at: row.created_at,
    updated_at: row.updated_at,
    uploader: {
      user_id: row.user_id,
      full_name: row.uploader_name || 'Admin',
    },
    download_url: `/api/weekly-meetings/${row.meeting_id}/document/download`,
  };
}

/**
 * Finds meeting document by meeting ID.
 *
 * @param {number} meetingId
 * @param {import('mysql2/promise').Connection} [connection]
 * @param {boolean} [forUpdate=false]
 * @returns {Promise<object|null>}
 */
async function findByMeetingId(meetingId, connection, forUpdate = false) {
  const db = connection || pool;
  let query = `
    SELECT
      d.document_id,
      d.meeting_id,
      d.user_id,
      d.file_name,
      d.file_path,
      d.file_type,
      d.file_size,
      d.created_at,
      d.updated_at,
      u.full_name AS uploader_name
    FROM meeting_documents d
    JOIN users u ON d.user_id = u.user_id
    WHERE d.meeting_id = ?
    LIMIT 1
  `;

  if (forUpdate) {
    query += ' FOR UPDATE';
  }

  const [rows] = await db.query(query, [meetingId]);
  if (rows.length === 0) {
    return null;
  }
  return rows[0];
}

/**
 * Retrieves only the file_path for a meeting's document.
 *
 * @param {number} meetingId
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<string|null>}
 */
async function findFilePathByMeetingId(meetingId, connection) {
  const db = connection || pool;
  const query = 'SELECT file_path FROM meeting_documents WHERE meeting_id = ? LIMIT 1';
  const [rows] = await db.query(query, [meetingId]);
  return rows[0]?.file_path || null;
}

/**
 * Inserts a new meeting document.
 *
 * @param {object} params
 * @param {number} params.meetingId
 * @param {number} params.userId
 * @param {string} params.fileName
 * @param {string} params.filePath
 * @param {string} params.fileType
 * @param {number} params.fileSize
 * @param {import('mysql2/promise').Connection} connection
 * @returns {Promise<number>} Inserted document_id
 */
async function create({ meetingId, userId, fileName, filePath, fileType, fileSize }, connection) {
  const db = connection || pool;
  const query = `
    INSERT INTO meeting_documents (meeting_id, user_id, file_name, file_path, file_type, file_size)
    VALUES (?, ?, ?, ?, ?, ?)
  `;
  const [result] = await db.query(query, [
    meetingId,
    userId,
    fileName,
    filePath,
    fileType,
    fileSize,
  ]);
  return result.insertId;
}

/**
 * Updates existing meeting document with new file details and latest uploader user_id.
 *
 * @param {object} params
 * @param {number} params.meetingId
 * @param {number} params.userId
 * @param {string} params.fileName
 * @param {string} params.filePath
 * @param {string} params.fileType
 * @param {number} params.fileSize
 * @param {import('mysql2/promise').Connection} connection
 * @returns {Promise<void>}
 */
async function updateByMeetingId({ meetingId, userId, fileName, filePath, fileType, fileSize }, connection) {
  const db = connection || pool;
  const query = `
    UPDATE meeting_documents
    SET
      user_id = ?,
      file_name = ?,
      file_path = ?,
      file_type = ?,
      file_size = ?,
      updated_at = CURRENT_TIMESTAMP
    WHERE meeting_id = ?
  `;
  await db.query(query, [
    userId,
    fileName,
    filePath,
    fileType,
    fileSize,
    meetingId,
  ]);
}

/**
 * Deletes meeting document by meeting ID.
 *
 * @param {number} meetingId
 * @param {import('mysql2/promise').Connection} connection
 * @returns {Promise<number>} Number of affected rows
 */
async function deleteByMeetingId(meetingId, connection) {
  const db = connection || pool;
  const query = 'DELETE FROM meeting_documents WHERE meeting_id = ?';
  const [result] = await db.query(query, [meetingId]);
  return result.affectedRows;
}

module.exports = {
  toDocumentObject,
  findByMeetingId,
  findFilePathByMeetingId,
  create,
  updateByMeetingId,
  deleteByMeetingId,
};
