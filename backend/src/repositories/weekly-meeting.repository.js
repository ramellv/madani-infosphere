'use strict';

/**
 * repositories/weekly-meeting.repository.js
 * Parameterized database queries and transaction operations for Weekly Meetings (Module 7).
 */

const pool = require('../db/pool');

/**
 * Maps raw database row to clean Weekly Meeting DTO.
 *
 * @param {object} row
 * @param {Array<object>} photos
 * @param {object|null} document
 * @returns {object}
 */
function toMeetingObject(row, photos = [], document = null) {
  return {
    meeting_id: row.meeting_id,
    meeting_date: row.meeting_date,
    agenda: row.agenda || null,
    summary: row.summary || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    creator: {
      user_id: row.user_id,
      full_name: row.creator_name,
    },
    photos: photos.map((p) => ({
      photo_id: p.photo_id,
      url: `/api/weekly-meetings/photos/${p.photo_id}`,
    })),
    document: document
      ? {
          document_id: document.document_id,
          file_name: document.file_name,
          file_type: document.file_type,
          file_size: Number(document.file_size),
          created_at: document.created_at,
          updated_at: document.updated_at,
          uploader: {
            user_id: document.user_id,
            full_name: document.uploader_name || 'Admin',
          },
          download_url: `/api/weekly-meetings/${document.meeting_id}/document/download`,
        }
      : null,
  };
}

/**
 * Finds all weekly meetings with pagination.
 *
 * @param {object} params
 * @param {number} [params.page=1]
 * @param {number} [params.limit=10]
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<{ items: Array<object>, totalItems: number }>}
 */
async function findAll({ page = 1, limit = 10 } = {}, connection) {
  const db = connection || pool;

  // 1. Total count query
  const countQuery = 'SELECT COUNT(*) AS total FROM weekly_meetings';
  const [countRows] = await db.query(countQuery);
  const totalItems = Number(countRows[0]?.total || 0);

  if (totalItems === 0) {
    return { items: [], totalItems: 0 };
  }

  // 2. Data query
  const offset = (page - 1) * limit;
  const dataQuery = `
    SELECT
      m.meeting_id,
      m.user_id,
      DATE_FORMAT(m.meeting_date, '%Y-%m-%d') AS meeting_date,
      m.agenda,
      m.summary,
      m.created_at,
      m.updated_at,
      u.full_name AS creator_name
    FROM weekly_meetings m
    JOIN users u ON m.user_id = u.user_id
    ORDER BY m.meeting_date DESC, m.meeting_id DESC
    LIMIT ? OFFSET ?
  `;
  const [rows] = await db.query(dataQuery, [Number(limit), Number(offset)]);

  if (rows.length === 0) {
    return { items: [], totalItems };
  }

  // 3. Batch fetch photos for all meetings in this page
  const meetingIds = rows.map((r) => r.meeting_id);
  const photosQuery = `
    SELECT photo_id, meeting_id, file_path
    FROM meeting_photos
    WHERE meeting_id IN (?)
    ORDER BY photo_id ASC
  `;
  const [photoRows] = await db.query(photosQuery, [meetingIds]);

  const photosByMeetingId = {};
  for (const photo of photoRows) {
    if (!photosByMeetingId[photo.meeting_id]) {
      photosByMeetingId[photo.meeting_id] = [];
    }
    photosByMeetingId[photo.meeting_id].push(photo);
  }

  // 4. Batch fetch documents for all meetings in this page
  const docsQuery = `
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
    WHERE d.meeting_id IN (?)
  `;
  const [docRows] = await db.query(docsQuery, [meetingIds]);

  const docsByMeetingId = {};
  for (const doc of docRows) {
    docsByMeetingId[doc.meeting_id] = doc;
  }

  const items = rows.map((row) =>
    toMeetingObject(
      row,
      photosByMeetingId[row.meeting_id] || [],
      docsByMeetingId[row.meeting_id] || null
    )
  );

  return { items, totalItems };
}

/**
 * Finds a single weekly meeting by ID including its associated photos and document.
 *
 * @param {number} meetingId
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<object|null>}
 */
async function findById(meetingId, connection) {
  const db = connection || pool;

  const dataQuery = `
    SELECT
      m.meeting_id,
      m.user_id,
      DATE_FORMAT(m.meeting_date, '%Y-%m-%d') AS meeting_date,
      m.agenda,
      m.summary,
      m.created_at,
      m.updated_at,
      u.full_name AS creator_name
    FROM weekly_meetings m
    JOIN users u ON m.user_id = u.user_id
    WHERE m.meeting_id = ?
    LIMIT 1
  `;
  const [rows] = await db.query(dataQuery, [meetingId]);

  if (rows.length === 0) {
    return null;
  }

  // Fetch photos
  const photosQuery = `
    SELECT photo_id, meeting_id, file_path
    FROM meeting_photos
    WHERE meeting_id = ?
    ORDER BY photo_id ASC
  `;
  const [photoRows] = await db.query(photosQuery, [meetingId]);

  // Fetch document
  const docQuery = `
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
  const [docRows] = await db.query(docQuery, [meetingId]);
  const doc = docRows.length > 0 ? docRows[0] : null;

  return toMeetingObject(rows[0], photoRows, doc);
}

/**
 * Creates a new weekly meeting record.
 *
 * @param {object} params
 * @param {number} params.userId
 * @param {string} params.meetingDate
 * @param {string|null} params.agenda
 * @param {string|null} params.summary
 * @param {import('mysql2/promise').Connection} connection
 * @returns {Promise<number>} Inserted meeting_id
 */
async function create({ userId, meetingDate, agenda, summary }, connection) {
  const db = connection || pool;
  const query = `
    INSERT INTO weekly_meetings (user_id, meeting_date, agenda, summary)
    VALUES (?, ?, ?, ?)
  `;
  const [result] = await db.query(query, [
    userId,
    meetingDate,
    agenda || null,
    summary || null,
  ]);
  return result.insertId;
}

/**
 * Adds photo records for a weekly meeting.
 *
 * @param {number} meetingId
 * @param {Array<string>} filePaths
 * @param {import('mysql2/promise').Connection} connection
 * @returns {Promise<void>}
 */
async function addPhotos(meetingId, filePaths, connection) {
  if (!filePaths || filePaths.length === 0) {
    return;
  }
  const db = connection || pool;
  const values = filePaths.map((fp) => [meetingId, fp]);
  const query = 'INSERT INTO meeting_photos (meeting_id, file_path) VALUES ?';
  await db.query(query, [values]);
}

/**
 * Updates metadata for an existing weekly meeting.
 *
 * @param {number} meetingId
 * @param {object} updateData
 * @param {import('mysql2/promise').Connection} connection
 * @returns {Promise<boolean>}
 */
async function update(meetingId, updateData, connection) {
  const db = connection || pool;
  const fields = [];
  const params = [];

  if (updateData.meetingDate !== undefined) {
    fields.push('meeting_date = ?');
    params.push(updateData.meetingDate);
  }
  if (updateData.agenda !== undefined) {
    fields.push('agenda = ?');
    params.push(updateData.agenda);
  }
  if (updateData.summary !== undefined) {
    fields.push('summary = ?');
    params.push(updateData.summary);
  }

  if (fields.length === 0) {
    return false;
  }

  params.push(meetingId);
  const query = `
    UPDATE weekly_meetings
    SET ${fields.join(', ')}
    WHERE meeting_id = ?
  `;
  const [result] = await db.query(query, params);
  return result.affectedRows > 0;
}

/**
 * Deletes a weekly meeting record.
 * Associated meeting_photos are automatically deleted by MySQL FOREIGN KEY ON DELETE CASCADE.
 *
 * @param {number} meetingId
 * @param {import('mysql2/promise').Connection} connection
 * @returns {Promise<boolean>}
 */
async function deleteById(meetingId, connection) {
  const db = connection || pool;
  const query = 'DELETE FROM weekly_meetings WHERE meeting_id = ?';
  const [result] = await db.query(query, [meetingId]);
  return result.affectedRows > 0;
}

/**
 * Finds all photo records for a given meeting ID.
 *
 * @param {number} meetingId
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<Array<{ photo_id: number, meeting_id: number, file_path: string }>>}
 */
async function findPhotosByMeetingId(meetingId, connection) {
  const db = connection || pool;
  const query = `
    SELECT photo_id, meeting_id, file_path
    FROM meeting_photos
    WHERE meeting_id = ?
    ORDER BY photo_id ASC
  `;
  const [rows] = await db.query(query, [meetingId]);
  return rows;
}

/**
 * Finds a single photo by photo_id.
 *
 * @param {number} photoId
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<{ photo_id: number, meeting_id: number, file_path: string }|null>}
 */
async function findPhotoById(photoId, connection) {
  const db = connection || pool;
  const query = `
    SELECT photo_id, meeting_id, file_path
    FROM meeting_photos
    WHERE photo_id = ?
    LIMIT 1
  `;
  const [rows] = await db.query(query, [photoId]);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Deletes a single photo record from database.
 *
 * @param {number} photoId
 * @param {import('mysql2/promise').Connection} connection
 * @returns {Promise<boolean>}
 */
async function deletePhotoById(photoId, connection) {
  const db = connection || pool;
  const query = 'DELETE FROM meeting_photos WHERE photo_id = ?';
  const [result] = await db.query(query, [photoId]);
  return result.affectedRows > 0;
}

/**
 * Counts how many other photo records reference the exact same file_path.
 *
 * @param {string} filePath
 * @param {number} excludePhotoId
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<number>}
 */
async function countOtherReferences(filePath, excludePhotoId, connection) {
  const db = connection || pool;
  const query = `
    SELECT COUNT(*) AS total
    FROM meeting_photos
    WHERE file_path = ? AND photo_id != ?
  `;
  const [rows] = await db.query(query, [filePath, excludePhotoId]);
  return Number(rows[0]?.total || 0);
}

module.exports = {
  findAll,
  findById,
  create,
  addPhotos,
  update,
  deleteById,
  findPhotosByMeetingId,
  findPhotoById,
  deletePhotoById,
  countOtherReferences,
};
