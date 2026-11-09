'use strict';

/**
 * services/weekly-meeting.service.js
 * Business logic, transaction orchestration, and safe filesystem operations for Weekly Meetings (Module 7).
 */

const path = require('path');
const fs = require('fs');
const pool = require('../db/pool');
const env = require('../config/env');
const weeklyMeetingRepository = require('../repositories/weekly-meeting.repository');
const meetingDocumentRepository = require('../repositories/meeting-document.repository');
const {
  validateCreateMeeting,
  validateUpdateMeeting,
} = require('../validations/weekly-meeting.validation');
const { cleanupUploadedFiles, MAX_PHOTO_COUNT } = require('../middleware/meetingUpload');
const { AppError } = require('../middleware/errorHandler');

/**
 * Safely unlinks a physical file from disk given its relative storage path.
 *
 * @param {string} relativeFilePath Relative path e.g. 'meetings/2026/uuid.jpg'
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
 * Retrieves paginated list of weekly meetings.
 *
 * @param {object} params
 * @param {number} [params.page=1]
 * @param {number} [params.limit=10]
 * @returns {Promise<object>}
 */
async function getWeeklyMeetings({ page = 1, limit = 10 } = {}) {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const rawLimit = parseInt(limit, 10) || 10;
  const safeLimit = Math.min(Math.max(1, rawLimit), 50);

  const { items, totalItems } = await weeklyMeetingRepository.findAll({
    page: safePage,
    limit: safeLimit,
  });

  const totalPages = Math.ceil(totalItems / safeLimit) || 1;

  return {
    items,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total_items: totalItems,
      total_pages: totalPages,
    },
  };
}

/**
 * Retrieves a single weekly meeting by ID.
 *
 * @param {number} meetingId
 * @returns {Promise<object>}
 */
async function getWeeklyMeetingById(meetingId) {
  const parsedId = parseInt(meetingId, 10);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID meeting tidak valid.');
  }

  const meeting = await weeklyMeetingRepository.findById(parsedId);
  if (!meeting) {
    throw new AppError('NOT_FOUND', 404, 'Weekly meeting tidak ditemukan.');
  }

  return meeting;
}

/**
 * Creates a new weekly meeting with optional photos.
 *
 * @param {object} params
 * @param {object} params.user Current user { user_id, role_id }
 * @param {object} params.body
 * @param {Array<object>} [params.files]
 * @returns {Promise<object>}
 */
async function createWeeklyMeeting({ user, body, files = [] }) {
  try {
    validateCreateMeeting(body);

    const hasEvidence = files.length > 0 || body.has_document === 'true' || body.has_document === true;
    if (!hasEvidence) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        'Minimal satu file bukti (foto dokumentasi atau dokumen notulensi) wajib dilampirkan.',
        [{ field: 'photos', message: 'Minimal satu file bukti (foto dokumentasi atau dokumen notulensi) wajib dilampirkan.' }]
      );
    }

    if (files.length > MAX_PHOTO_COUNT) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        `Maksimal ${MAX_PHOTO_COUNT} foto per pertemuan.`,
        [{ field: 'photos', message: `Maksimal ${MAX_PHOTO_COUNT} foto per pertemuan.` }]
      );
    }
  } catch (validationErr) {
    // If validation fails, immediately remove any files written by Multer
    await cleanupUploadedFiles(files);
    throw validationErr;
  }

  const yearFolder = new Date().getUTCFullYear().toString();
  const relativeFilePaths = files.map((f) => `meetings/${yearFolder}/${f.filename}`);

  const conn = await pool.getConnection();
  let meetingId;

  try {
    await conn.beginTransaction();

    meetingId = await weeklyMeetingRepository.create(
      {
        userId: user.user_id,
        meetingDate: String(body.meeting_date).trim(),
        agenda: body.agenda ? String(body.agenda).trim() : null,
        summary: body.summary ? String(body.summary).trim() : null,
      },
      conn
    );

    if (relativeFilePaths.length > 0) {
      await weeklyMeetingRepository.addPhotos(meetingId, relativeFilePaths, conn);
    }

    await conn.commit();
  } catch (dbErr) {
    await conn.rollback();
    // Rollback DB: remove newly uploaded physical files to prevent orphans
    await cleanupUploadedFiles(files);
    throw dbErr;
  } finally {
    conn.release();
  }

  return {
    meeting_id: meetingId,
    message: 'Weekly meeting berhasil dicatat.',
  };
}

/**
 * Updates an existing weekly meeting metadata and photos.
 *
 * @param {object} params
 * @param {number} params.meetingId
 * @param {object} params.user Current user
 * @param {object} params.body
 * @param {Array<object>} [params.files]
 * @returns {Promise<object>}
 */
async function updateWeeklyMeeting({ meetingId, user, body, files = [] }) {
  const parsedId = parseInt(meetingId, 10);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    await cleanupUploadedFiles(files);
    throw new AppError('VALIDATION_ERROR', 400, 'ID meeting tidak valid.');
  }

  const existing = await weeklyMeetingRepository.findById(parsedId);
  if (!existing) {
    await cleanupUploadedFiles(files);
    throw new AppError('NOT_FOUND', 404, 'Weekly meeting tidak ditemukan.');
  }

  let deletePhotoIds = [];
  try {
    const validated = validateUpdateMeeting(body);
    deletePhotoIds = validated.deletePhotoIds;
  } catch (validationErr) {
    await cleanupUploadedFiles(files);
    throw validationErr;
  }

  // Check quota constraint: existing - deleted + new <= MAX_PHOTO_COUNT
  const currentPhotos = await weeklyMeetingRepository.findPhotosByMeetingId(parsedId);
  const remainingPhotosCount = currentPhotos.filter(
    (p) => !deletePhotoIds.includes(p.photo_id)
  ).length;

  const totalPhotosAfterUpdate = remainingPhotosCount + files.length;
  if (totalPhotosAfterUpdate > MAX_PHOTO_COUNT) {
    await cleanupUploadedFiles(files);
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Total foto untuk satu pertemuan tidak boleh melebihi ${MAX_PHOTO_COUNT} foto.`,
      [{ field: 'photos', message: `Maksimal ${MAX_PHOTO_COUNT} foto per pertemuan.` }]
    );
  }

  // Prevent stripping all evidence from meetings that previously had evidence
  const existingDoc = await meetingDocumentRepository.findByMeetingId(parsedId);
  const hadEvidence = currentPhotos.length > 0 || Boolean(existingDoc);
  if (hadEvidence && remainingPhotosCount === 0 && files.length === 0 && !existingDoc) {
    await cleanupUploadedFiles(files);
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Catatan rapat wajib mempertahankan minimal 1 file bukti (foto dokumentasi atau dokumen notulensi).',
      [{ field: 'photos', message: 'Tidak dapat menghapus seluruh foto karena rapat belum memiliki dokumen notulensi pengganti.' }]
    );
  }

  const photosToDelete = currentPhotos.filter((p) => deletePhotoIds.includes(p.photo_id));

  const yearFolder = new Date().getUTCFullYear().toString();
  const newRelativePaths = files.map((f) => `meetings/${yearFolder}/${f.filename}`);

  const updateData = {};
  if (body.meeting_date !== undefined) {
    updateData.meetingDate = String(body.meeting_date).trim();
  }
  if (body.agenda !== undefined) {
    updateData.agenda = body.agenda ? String(body.agenda).trim() : null;
  }
  if (body.summary !== undefined) {
    updateData.summary = body.summary ? String(body.summary).trim() : null;
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    if (Object.keys(updateData).length > 0) {
      await weeklyMeetingRepository.update(parsedId, updateData, conn);
    }

    if (photosToDelete.length > 0) {
      for (const photo of photosToDelete) {
        await weeklyMeetingRepository.deletePhotoById(photo.photo_id, conn);
      }
    }

    if (newRelativePaths.length > 0) {
      await weeklyMeetingRepository.addPhotos(parsedId, newRelativePaths, conn);
    }

    await conn.commit();
  } catch (dbErr) {
    await conn.rollback();
    // Rollback DB: remove newly uploaded files only; preserve old files
    await cleanupUploadedFiles(files);
    throw dbErr;
  } finally {
    conn.release();
  }

  // After DB commit: safely unlink deleted old photos from disk if not referenced elsewhere
  for (const photo of photosToDelete) {
    const otherRefs = await weeklyMeetingRepository.countOtherReferences(
      photo.file_path,
      photo.photo_id
    );
    if (otherRefs === 0) {
      await safeUnlinkRelativeFile(photo.file_path);
    }
  }

  return {
    meeting_id: parsedId,
    message: 'Weekly meeting berhasil diperbarui.',
  };
}

/**
 * Deletes an existing weekly meeting and all associated documentation photos.
 *
 * @param {object} params
 * @param {number} params.meetingId
 * @returns {Promise<object>}
 */
async function deleteWeeklyMeeting({ meetingId }) {
  const parsedId = parseInt(meetingId, 10);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID meeting tidak valid.');
  }

  const conn = await pool.getConnection();
  let photos = [];
  let docFilePath = null;

  try {
    await conn.beginTransaction();

    // 1. Verify meeting exists and lock row with FOR UPDATE
    const [meetingRows] = await conn.query(
      'SELECT meeting_id FROM weekly_meetings WHERE meeting_id = ? FOR UPDATE',
      [parsedId]
    );

    if (meetingRows.length === 0) {
      throw new AppError('NOT_FOUND', 404, 'Weekly meeting tidak ditemukan.');
    }

    // 2. Query associated photo and document file paths INSIDE the transaction
    photos = await weeklyMeetingRepository.findPhotosByMeetingId(parsedId, conn);
    docFilePath = await meetingDocumentRepository.findFilePathByMeetingId(parsedId, conn);

    // 3. Delete weekly meeting (cascade deletes meeting_photos and meeting_documents)
    await weeklyMeetingRepository.deleteById(parsedId, conn);

    await conn.commit();
  } catch (dbErr) {
    await conn.rollback();
    throw dbErr;
  } finally {
    conn.release();
  }

  // After DB commit: safely remove physical files from disk if not referenced elsewhere
  for (const photo of photos) {
    const otherRefs = await weeklyMeetingRepository.countOtherReferences(
      photo.file_path,
      photo.photo_id
    );
    if (otherRefs === 0) {
      await safeUnlinkRelativeFile(photo.file_path);
    }
  }

  if (docFilePath) {
    await safeUnlinkRelativeFile(docFilePath);
  }

  return {
    meeting_id: parsedId,
    message: 'Weekly meeting berhasil dihapus.',
  };
}

/**
 * Prepares a photo file for safe serving to authenticated clients.
 *
 * @param {number} photoId
 * @returns {Promise<{ absolutePath: string, ext: string }>}
 */
async function getPhotoForServing(photoId) {
  const parsedId = parseInt(photoId, 10);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID foto tidak valid.');
  }

  const photo = await weeklyMeetingRepository.findPhotoById(parsedId);
  if (!photo) {
    throw new AppError('NOT_FOUND', 404, 'Foto tidak ditemukan.');
  }

  const uploadRoot = path.resolve(env.upload.dir);
  const absolutePath = path.resolve(uploadRoot, photo.file_path);

  const relativeToRoot = path.relative(uploadRoot, absolutePath);
  if (relativeToRoot.startsWith('..') || path.isAbsolute(relativeToRoot)) {
    throw new AppError('FORBIDDEN', 403, 'Akses berkas tidak valid.');
  }

  try {
    await fs.promises.access(absolutePath, fs.constants.R_OK);
  } catch {
    throw new AppError('NOT_FOUND', 404, 'Berkas fisik foto tidak ditemukan di server.');
  }

  return {
    absolutePath,
    ext: path.extname(absolutePath).toLowerCase(),
  };
}

/**
 * Deletes a single photo record and its physical file.
 *
 * @param {object} params
 * @param {number} params.photoId
 * @returns {Promise<object>}
 */
async function deletePhoto({ photoId }) {
  const parsedId = parseInt(photoId, 10);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID foto tidak valid.');
  }

  const photo = await weeklyMeetingRepository.findPhotoById(parsedId);
  if (!photo) {
    throw new AppError('NOT_FOUND', 404, 'Foto tidak ditemukan.');
  }

  const otherRefs = await weeklyMeetingRepository.countOtherReferences(photo.file_path, parsedId);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await weeklyMeetingRepository.deletePhotoById(parsedId, conn);
    await conn.commit();
  } catch (dbErr) {
    await conn.rollback();
    throw dbErr;
  } finally {
    conn.release();
  }

  if (otherRefs === 0) {
    await safeUnlinkRelativeFile(photo.file_path);
  }

  return {
    photo_id: parsedId,
    message: 'Foto berhasil dihapus.',
  };
}

module.exports = {
  getWeeklyMeetings,
  getWeeklyMeetingById,
  createWeeklyMeeting,
  updateWeeklyMeeting,
  deleteWeeklyMeeting,
  getPhotoForServing,
  deletePhoto,
  safeUnlinkRelativeFile,
};
