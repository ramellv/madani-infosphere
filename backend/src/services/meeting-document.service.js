'use strict';

/**
 * services/meeting-document.service.js
 * Business logic, transaction management, and safe filesystem operations for Meeting Documents.
 */

const path = require('path');
const fs = require('fs');
const pool = require('../db/pool');
const env = require('../config/env');
const meetingDocumentRepository = require('../repositories/meeting-document.repository');
const { AppError } = require('../middleware/errorHandler');

/**
 * Safely unlinks a physical file from disk given its relative storage path.
 *
 * @param {string} relativeFilePath Relative path e.g. 'meetings/docs/2026/uuid.pdf'
 */
async function safeUnlinkRelativeFile(relativeFilePath) {
  if (!relativeFilePath) return;

  const uploadRoot = path.resolve(env.upload.dir);
  const absolutePath = path.resolve(uploadRoot, relativeFilePath);

  const relativeToRoot = path.relative(uploadRoot, absolutePath);
  if (relativeToRoot.startsWith('..') || path.isAbsolute(relativeToRoot)) {
    console.error(`[SECURITY_ALERT] Invalid file path traversal attempt prevented: ${relativeFilePath}`);
    return;
  }

  if (fs.existsSync(absolutePath)) {
    try {
      await fs.promises.unlink(absolutePath);
    } catch (err) {
      console.error(`[CLEANUP_FAILED][ORPHAN_FILE] Path: ${absolutePath}, Error: ${err.message}`);
    }
  }
}

/**
 * Uploads a first document or replaces existing document for a weekly meeting.
 *
 * @param {object} params
 * @param {number} params.meetingId
 * @param {number} params.userId
 * @param {object} params.file Multer file object
 * @returns {Promise<{ isNew: boolean, document: object }>}
 */
async function upsertDocument({ meetingId, userId, file }) {
  const parsedMeetingId = parseInt(meetingId, 10);
  if (!Number.isInteger(parsedMeetingId) || parsedMeetingId <= 0) {
    if (file?.path && fs.existsSync(file.path)) {
      await fs.promises.unlink(file.path).catch(() => {});
    }
    throw new AppError('VALIDATION_ERROR', 400, 'ID meeting tidak valid.');
  }

  const uploadRoot = path.resolve(env.upload.dir);
  const relativePath = path.relative(uploadRoot, file.path).replace(/\\/g, '/');

  let oldFilePath = null;
  let isNew = false;
  let documentRecord = null;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Verify meeting exists and lock row
    const [meetingRows] = await conn.query(
      'SELECT meeting_id FROM weekly_meetings WHERE meeting_id = ? FOR UPDATE',
      [parsedMeetingId]
    );

    if (meetingRows.length === 0) {
      throw new AppError('NOT_FOUND', 404, 'Weekly meeting tidak ditemukan.');
    }

    // 2. Check if a document already exists for this meeting
    const existingDoc = await meetingDocumentRepository.findByMeetingId(parsedMeetingId, conn, true);

    if (existingDoc) {
      // Replace flow: record old file path to unlink after commit
      oldFilePath = existingDoc.file_path;
      isNew = false;

      await meetingDocumentRepository.updateByMeetingId(
        {
          meetingId: parsedMeetingId,
          userId,
          fileName: file.originalname,
          filePath: relativePath,
          fileType: file.mimetype,
          fileSize: file.size,
        },
        conn
      );
    } else {
      // First upload flow
      isNew = true;

      await meetingDocumentRepository.create(
        {
          meetingId: parsedMeetingId,
          userId,
          fileName: file.originalname,
          filePath: relativePath,
          fileType: file.mimetype,
          fileSize: file.size,
        },
        conn
      );
    }

    // 3. Fetch latest state for response
    documentRecord = await meetingDocumentRepository.findByMeetingId(parsedMeetingId, conn, false);

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    // Clean up newly uploaded file since transaction failed
    await safeUnlinkRelativeFile(relativePath);
    throw err;
  } finally {
    conn.release();
  }

  // 4. Safely unlink old file AFTER successful transaction commit
  if (oldFilePath && oldFilePath !== relativePath) {
    await safeUnlinkRelativeFile(oldFilePath);
  }

  return {
    isNew,
    document: meetingDocumentRepository.toDocumentObject(documentRecord),
  };
}

/**
 * Prepares a meeting document for secure streaming download.
 *
 * @param {number} meetingId
 * @returns {Promise<{ absolutePath: string, fileName: string, fileType: string, fileSize: number }>}
 */
async function getDocumentForDownload(meetingId) {
  const parsedMeetingId = parseInt(meetingId, 10);
  if (!Number.isInteger(parsedMeetingId) || parsedMeetingId <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID meeting tidak valid.');
  }

  const doc = await meetingDocumentRepository.findByMeetingId(parsedMeetingId);
  if (!doc) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen notulensi tidak ditemukan.');
  }

  const uploadRoot = path.resolve(env.upload.dir);
  const absolutePath = path.resolve(uploadRoot, doc.file_path);

  // Security: prevent directory traversal
  const relativeToRoot = path.relative(uploadRoot, absolutePath);
  if (relativeToRoot.startsWith('..') || path.isAbsolute(relativeToRoot)) {
    throw new AppError('FORBIDDEN', 403, 'Akses berkas tidak valid.');
  }

  try {
    await fs.promises.access(absolutePath, fs.constants.R_OK);
  } catch {
    throw new AppError('NOT_FOUND', 404, 'Berkas fisik dokumen tidak ditemukan di server.');
  }

  return {
    absolutePath,
    fileName: doc.file_name,
    fileType: doc.file_type,
    fileSize: Number(doc.file_size),
  };
}

/**
 * Deletes meeting document metadata and cleans up its physical file.
 *
 * @param {object} params
 * @param {number} params.meetingId
 * @returns {Promise<{ meeting_id: number, message: string }>}
 */
async function deleteDocument({ meetingId }) {
  const parsedMeetingId = parseInt(meetingId, 10);
  if (!Number.isInteger(parsedMeetingId) || parsedMeetingId <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID meeting tidak valid.');
  }

  let filePathToUnlink = null;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Verify meeting exists and lock parent row for consistent locking hierarchy
    const [meetingRows] = await conn.query(
      'SELECT meeting_id FROM weekly_meetings WHERE meeting_id = ? FOR UPDATE',
      [parsedMeetingId]
    );

    if (meetingRows.length === 0) {
      throw new AppError('NOT_FOUND', 404, 'Weekly meeting tidak ditemukan.');
    }

    // 2. Lock and verify document row
    const existingDoc = await meetingDocumentRepository.findByMeetingId(parsedMeetingId, conn, true);
    if (!existingDoc) {
      throw new AppError('NOT_FOUND', 404, 'Dokumen notulensi tidak ditemukan.');
    }

    filePathToUnlink = existingDoc.file_path;

    await meetingDocumentRepository.deleteByMeetingId(parsedMeetingId, conn);

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  // Safely unlink physical file after commit
  if (filePathToUnlink) {
    await safeUnlinkRelativeFile(filePathToUnlink);
  }

  return {
    meeting_id: parsedMeetingId,
    message: 'Dokumen notulensi berhasil dihapus.',
  };
}

module.exports = {
  safeUnlinkRelativeFile,
  upsertDocument,
  getDocumentForDownload,
  deleteDocument,
};
