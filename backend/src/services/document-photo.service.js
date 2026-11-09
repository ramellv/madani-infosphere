'use strict';

/**
 * services/document-photo.service.js
 * Business logic and transaction coordinator for Document Photo attachments (Tahap 3B.2).
 *
 * Rules:
 * - Max 5 photos per document (strictly enforced via pessimistic row locking SELECT ... FOR UPDATE)
 * - Operations allowed only on active documents (deleted_at IS NULL)
 * - Trash documents reject photo operations with 404 (per Section C.5)
 * - Safe file cleanup on failure (no orphan files on transaction rollback)
 * - Safe post-commit unlinking on delete (physical file never removed before DB commit)
 * - Prepared for atomic audit trail integration in Tahap 3B.4
 */

const path = require('path');
const fs = require('fs');
const env = require('../config/env');
const pool = require('../db/pool');
const documentRepository = require('../repositories/document.repository');
const documentPhotoRepository = require('../repositories/document-photo.repository');
const activityLogService = require('./activity-log.service');
const { cleanupUploadedFiles } = require('../middleware/documentPhotoUpload');
const { AppError } = require('../middleware/errorHandler');

const MAX_PHOTOS_PER_DOCUMENT = 5;

/**
 * Safely unlinks a physical file from disk given its relative storage path.
 * Includes strict path traversal prevention.
 *
 * @param {string} relativeFilePath Relative path e.g. 'documents/photos/2026/uuid.jpg'
 */
async function safeUnlinkRelativeFile(relativeFilePath) {
  if (!relativeFilePath || typeof relativeFilePath !== 'string') {
    return;
  }

  const uploadRoot = path.resolve(env.upload.dir);
  const absolutePath = path.resolve(uploadRoot, relativeFilePath);

  const relativeToRoot = path.relative(uploadRoot, absolutePath);
  if (relativeToRoot.startsWith('..') || path.isAbsolute(relativeToRoot)) {
    console.error(`[SECURITY_ALERT] Invalid file path traversal attempt prevented: ${relativeFilePath}`);
    return;
  }

  try {
    if (fs.existsSync(absolutePath)) {
      await fs.promises.unlink(absolutePath);
    }
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error(`[CLEANUP_FAILED][ORPHAN_FILE] Path: ${absolutePath}, Error: ${err.message}`);
    }
  }
}

/**
 * Retrieves the list of photos for an active document.
 * Rejects with 404 if the document does not exist or is in Trash.
 *
 * @param {number|string} documentId
 * @returns {Promise<Array<object>>}
 */
async function listPhotos(documentId) {
  const parsedDocId = Number(documentId);
  if (!Number.isInteger(parsedDocId) || parsedDocId <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID dokumen tidak valid.');
  }

  const doc = await documentRepository.findById(parsedDocId);
  if (!doc || doc.deleted_at !== null) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan atau berada di tempat sampah.');
  }

  const photos = await documentPhotoRepository.findByDocumentId(parsedDocId);
  return photos;
}

/**
 * Retrieves a single photo by its photo_id and document_id.
 * Rejects with 404 if the document does not exist, is in Trash, or photo is not found.
 *
 * @param {number|string} documentId
 * @param {number|string} photoId
 * @returns {Promise<object>}
 */
async function getPhotoById(documentId, photoId) {
  const parsedDocId = Number(documentId);
  const parsedPhotoId = Number(photoId);

  if (!Number.isInteger(parsedDocId) || parsedDocId <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID dokumen tidak valid.');
  }
  if (!Number.isInteger(parsedPhotoId) || parsedPhotoId <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID foto tidak valid.');
  }

  const doc = await documentRepository.findById(parsedDocId);
  if (!doc || doc.deleted_at !== null) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan atau berada di tempat sampah.');
  }

  const photo = await documentPhotoRepository.findById(parsedPhotoId, parsedDocId);
  if (!photo) {
    throw new AppError('NOT_FOUND', 404, 'Foto tidak ditemukan atau tidak terkait dengan dokumen ini.');
  }

  return photo;
}

/**
 * Adds one or more photos to a document with pessimistic row locking to guarantee
 * concurrency-safe enforcement of the 5-photo maximum limit.
 *
 * Transaction Flow:
 * 1. Acquire transaction connection
 * 2. Lock document row with SELECT ... FOR UPDATE
 * 3. Verify document exists and is active (not soft deleted)
 * 4. Count existing photos on the locked connection
 * 5. Verify existingCount + newFiles <= 5
 * 6. Insert photo records via bulk insert
 * 7. (Audit Trail hook in Tahap 3B.4)
 * 8. Commit transaction
 * 9. On error: rollback transaction and immediately unlink uploaded files from disk
 *
 * @param {number|string} documentId
 * @param {Array<object>} files Multer file objects
 * @param {object} [actor] Authenticated user performing the upload
 * @returns {Promise<Array<object>>} Newly added photo records
 */
async function addPhotos(documentId, files, actor = null, requestContext = null) {
  const parsedDocId = Number(documentId);
  if (!Number.isInteger(parsedDocId) || parsedDocId <= 0) {
    await cleanupUploadedFiles(files);
    throw new AppError('VALIDATION_ERROR', 400, 'ID dokumen tidak valid.');
  }

  if (!Array.isArray(files) || files.length === 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'Minimal 1 berkas foto wajib diunggah.');
  }

  if (files.length > MAX_PHOTOS_PER_DOCUMENT) {
    await cleanupUploadedFiles(files);
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Jumlah berkas melebihi batas maksimum ${MAX_PHOTOS_PER_DOCUMENT} foto per unggahan.`
    );
  }

  const uploadRoot = path.resolve(env.upload.dir);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    // 1. Pessimistic row locking on target document
    const doc = await documentRepository.findByIdForUpdate(parsedDocId, connection);
    if (!doc) {
      throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
    }

    if (doc.deleted_at !== null) {
      throw new AppError('NOT_FOUND', 404, 'Dokumen berada di tempat sampah. Foto tidak dapat ditambahkan.');
    }

    // 2. Count existing photos on the locked connection
    const existingCount = await documentPhotoRepository.countByDocumentId(parsedDocId, connection);

    // 3. Strict 5-photo maximum limit check
    if (existingCount + files.length > MAX_PHOTOS_PER_DOCUMENT) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        `Maksimal ${MAX_PHOTOS_PER_DOCUMENT} foto per dokumen. Dokumen saat ini memiliki ${existingCount} foto, tidak dapat menambahkan ${files.length} foto lagi.`,
        [
          {
            field: 'photos',
            message: `Batas ${MAX_PHOTOS_PER_DOCUMENT} foto terlampaui (eksisting: ${existingCount}, baru: ${files.length}).`,
          },
        ]
      );
    }

    // 4. Map file objects to database records with POSIX relative paths
    const photoRecords = files.map((file) => {
      const absPath = path.isAbsolute(file.path) ? file.path : path.resolve(uploadRoot, file.path);
      const relPath = path.relative(uploadRoot, absPath).replace(/\\/g, '/');
      const fileSize =
        file.size !== undefined && file.size !== null
          ? file.size
          : fs.existsSync(absPath)
            ? fs.statSync(absPath).size
            : 0;

      return {
        document_id: parsedDocId,
        file_path: relPath,
        file_name: file.originalname || path.basename(file.path),
        file_type: file.mimetype || 'image/jpeg',
        file_size: fileSize,
      };
    });

    // 5. Bulk insert records into document_photos
    const result = await documentPhotoRepository.createBulk(photoRecords, connection);

    // 6. Retrieve newly created rows with database-generated IDs and UTC timestamps
    let createdPhotos = [];
    if (result && result.insertId > 0) {
      const [rows] = await connection.query(
        `SELECT photo_id, document_id, file_path, file_name, file_type, file_size, created_at
         FROM document_photos
         WHERE document_id = ? AND photo_id >= ?
         ORDER BY photo_id ASC`,
        [parsedDocId, result.insertId]
      );
      createdPhotos = rows.map(documentPhotoRepository.toDocumentPhotoObject);
    }

    if (createdPhotos.length === 0) {
      createdPhotos = await documentPhotoRepository.findByDocumentId(parsedDocId, connection);
    }

    // 7. Atomic Audit Trail: Record DOCUMENT_PHOTOS_ADDED on same connection
    await activityLogService.logActivity(
      {
        action: 'DOCUMENT_PHOTOS_ADDED',
        entityType: 'document',
        entityId: parsedDocId,
        description: `Menambahkan ${files.length} foto lampiran`,
        actor,
        metadata: {
          document_id: parsedDocId,
          photo_count: files.length,
          file_names: files.map((f) => f.originalname || path.basename(f.path)),
        },
        requestContext,
      },
      connection
    );

    // 8. Commit transaction atomically
    await connection.commit();

    return createdPhotos;
  } catch (err) {
    // 8. Rollback and cleanup files on any transaction failure
    await connection.rollback().catch(() => { });
    await cleanupUploadedFiles(files);
    throw err;
  } finally {
    connection.release();
  }
}

/**
 * Deletes a single photo from a document with safe post-commit file unlinking.
 *
 * Transaction Flow:
 * 1. Acquire transaction connection
 * 2. Lock document row with SELECT ... FOR UPDATE
 * 3. Verify document exists and is active (not soft deleted)
 * 4. Verify photo exists and belongs to document
 * 5. Delete photo record from database
 * 6. (Audit Trail hook in Tahap 3B.4)
 * 7. Commit transaction
 * 8. AFTER commit: safely unlink physical file from disk
 *
 * @param {number|string} documentId
 * @param {number|string} photoId
 * @param {object} [actor] Authenticated user performing the deletion
 * @returns {Promise<{ success: boolean, photo_id: number }>}
 */
async function deletePhoto(documentId, photoId, actor = null, requestContext = null) {
  const parsedDocId = Number(documentId);
  const parsedPhotoId = Number(photoId);

  if (!Number.isInteger(parsedDocId) || parsedDocId <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID dokumen tidak valid.');
  }
  if (!Number.isInteger(parsedPhotoId) || parsedPhotoId <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID foto tidak valid.');
  }

  const connection = await pool.getConnection();
  let physicalPathToUnlink = null;

  try {
    await connection.beginTransaction();

    // 1. Pessimistic row locking on target document
    const doc = await documentRepository.findByIdForUpdate(parsedDocId, connection);
    if (!doc) {
      throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
    }

    if (doc.deleted_at !== null) {
      throw new AppError('NOT_FOUND', 404, 'Dokumen berada di tempat sampah. Foto tidak dapat dihapus.');
    }

    // 2. Fetch photo metadata using same locked connection
    const photo = await documentPhotoRepository.findById(parsedPhotoId, parsedDocId, connection);
    if (!photo) {
      throw new AppError('NOT_FOUND', 404, 'Foto tidak ditemukan atau tidak terkait dengan dokumen ini.');
    }

    // 3. Delete metadata in database
    const deleted = await documentPhotoRepository.deleteById(parsedPhotoId, connection);
    if (!deleted) {
      throw new AppError('NOT_FOUND', 404, 'Foto tidak ditemukan atau gagal dihapus.');
    }

    physicalPathToUnlink = photo.file_path;

    // 4. Atomic Audit Trail: Record DOCUMENT_PHOTO_DELETED on same connection
    await activityLogService.logActivity(
      {
        action: 'DOCUMENT_PHOTO_DELETED',
        entityType: 'document',
        entityId: parsedDocId,
        description: `Menghapus foto lampiran '${photo.file_name}'`,
        actor,
        metadata: {
          document_id: parsedDocId,
          photo_id: parsedPhotoId,
          file_name: photo.file_name,
        },
        requestContext,
      },
      connection
    );

    // 5. Commit transaction atomically
    await connection.commit();
  } catch (err) {
    await connection.rollback().catch(() => { });
    throw err;
  } finally {
    connection.release();
  }

  // 5. Post-commit: safely unlink physical file only after database commit succeeded
  if (physicalPathToUnlink) {
    try {
      const otherRefs = await documentPhotoRepository.countByFilePath(physicalPathToUnlink, parsedPhotoId);
      if (otherRefs === 0) {
        await safeUnlinkRelativeFile(physicalPathToUnlink);
      }
    } catch (unlinkErr) {
      console.error(`[CLEANUP_FAILED][ORPHAN_FILE] Path: ${physicalPathToUnlink}, Error: ${unlinkErr.message}`);
    }
  }

  return {
    success: true,
    photo_id: parsedPhotoId,
  };
}

module.exports = {
  listPhotos,
  getPhotoById,
  addPhotos,
  deletePhoto,
  safeUnlinkRelativeFile,
  MAX_PHOTOS_PER_DOCUMENT,
};

