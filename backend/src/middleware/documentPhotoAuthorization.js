'use strict';

/**
 * middleware/documentPhotoAuthorization.js
 * Authorization guards for Document Photo sub-resource endpoints (Tahap 3B.3).
 *
 * Rules:
 * - Read access (GET /photos, GET /photos/:photoId):
 *     - Admin, Super Admin, and Staff (including Direksi) can view active documents.
 *     - Soft-deleted (Trash) documents strictly return 404 for all roles.
 * - Mutation access (POST /photos, DELETE /photos/:photoId):
 *     - Admin and Super Admin can manage photos on any active document across all sections.
 *     - Staff can ONLY manage photos on active documents they own AND within their division's allowed section(s).
 *     - Read-only divisions (e.g. Direksi, division_id = 10) are strictly forbidden (403).
 *     - On POST, this guard runs BEFORE Multer to prevent unprivileged file writes to disk.
 */

const documentRepository = require('../repositories/document.repository');
const { resolveStaffAllowedSections } = require('../services/document.service');
const {
  ROLE_ID,
  VALID_ROLE_IDS,
  isAdminEquivalentRole,
} = require('../constants/roles');
const { ALLOWED_MODULES } = require('../constants/permissions');
const { AppError } = require('./errorHandler');

/**
 * Authorization guard for read-only access to document photos.
 * Ensures the document exists, is active (not soft deleted), and user has valid role.
 */
async function requireDocumentPhotoAccess(req, _res, next) {
  try {
    if (!req.user || !Number.isInteger(req.user.role_id)) {
      return next(new AppError('UNAUTHENTICATED', 401, 'Autentikasi diperlukan.'));
    }

    if (!VALID_ROLE_IDS.includes(req.user.role_id)) {
      return next(new AppError('FORBIDDEN', 403, 'Anda tidak memiliki akses ke fitur ini.'));
    }

    const documentId = parseInt(req.params.id, 10);
    if (!Number.isInteger(documentId) || documentId <= 0) {
      return next(new AppError('VALIDATION_ERROR', 400, 'ID dokumen tidak valid.'));
    }

    const doc = await documentRepository.findById(documentId);
    if (!doc || doc.deleted_at !== null || !ALLOWED_MODULES.includes(doc.module)) {
      return next(new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.'));
    }

    req.targetDocument = doc;
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Pre-Multer authorization guard for mutating document photos (POST upload and DELETE).
 * Enforces ownership and section boundaries before file bytes are buffered or written to disk.
 */
async function requireDocumentPhotoMutation(req, _res, next) {
  try {
    if (!req.user || !Number.isInteger(req.user.role_id)) {
      return next(new AppError('UNAUTHENTICATED', 401, 'Autentikasi diperlukan.'));
    }

    const documentId = parseInt(req.params.id, 10);
    if (!Number.isInteger(documentId) || documentId <= 0) {
      return next(new AppError('VALIDATION_ERROR', 400, 'ID dokumen tidak valid.'));
    }

    const doc = await documentRepository.findById(documentId);
    if (!doc || doc.deleted_at !== null || !ALLOWED_MODULES.includes(doc.module)) {
      return next(new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.'));
    }

    // Admin & Super Admin have universal operational authority across active documents
    if (isAdminEquivalentRole(req.user.role_id)) {
      req.targetDocument = doc;
      return next();
    }

    // Staff authorization (Role 2)
    if (req.user.role_id === ROLE_ID.STAFF) {
      // 1. Division upload capability check (Direksi and unconfigured divisions have 0 allowed sections)
      const { divisionId, allowedSections } = await resolveStaffAllowedSections(req.user);
      if (!divisionId || !Array.isArray(allowedSections) || allowedSections.length === 0) {
        return next(
          new AppError('FORBIDDEN', 403, 'Divisi Anda tidak memiliki kewenangan mengelola foto dokumen.')
        );
      }

      // 2. Ownership verification: Staff can only modify their own documents
      const uploaderUserId = doc.uploader ? Number(doc.uploader.user_id) : Number(doc.user_id);
      if (uploaderUserId !== Number(req.user.user_id)) {
        return next(
          new AppError('FORBIDDEN', 403, 'Anda hanya dapat mengelola foto pada dokumen milik Anda sendiri.')
        );
      }

      // 3. Section boundary verification: Document must reside in Staff's allowed section(s)
      const docSectionId = doc.section ? Number(doc.section.section_id) : Number(doc.section_id);
      if (!allowedSections.includes(docSectionId)) {
        return next(
          new AppError(
            'FORBIDDEN',
            403,
            'Anda tidak memiliki kewenangan mengelola foto dokumen di luar seksi divisi Anda.'
          )
        );
      }

      req.targetDocument = doc;
      return next();
    }

    // Fails closed for any unexpected role
    return next(new AppError('FORBIDDEN', 403, 'Anda tidak memiliki akses ke fitur ini.'));
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  requireDocumentPhotoAccess,
  requireDocumentPhotoMutation,
};

