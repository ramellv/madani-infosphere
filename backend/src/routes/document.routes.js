'use strict';

/**
 * routes/document.routes.js
 * Express routing for documents endpoints (Module 2).
 *
 *   GET    /api/documents          — catalog list (all authenticated)
 *   GET    /api/documents/trash    — trash list (Super Admin only)
 *   POST   /api/documents          — upload new document (Admin / Staff within division)
 *   GET    /api/documents/:id      — document detail (all authenticated)
 *   GET    /api/documents/:id/download — download file (all authenticated)
 *   PATCH  /api/documents/:id      — edit metadata (Admin / owner Staff within division)
 *   DELETE /api/documents/:id      — soft delete document (Admin & Super Admin only)
 *   POST   /api/documents/:id/restore — restore document (Super Admin only)
 */

const { Router } = require('express');
const multer = require('multer');
const documentController = require('../controllers/document.controller');
const documentPhotoController = require('../controllers/document-photo.controller');
const documentService = require('../services/document.service');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { uploadMiddleware } = require('../middleware/upload');
const { documentPhotoUploadMiddleware } = require('../middleware/documentPhotoUpload');
const {
  requireDocumentPhotoAccess,
  requireDocumentPhotoMutation,
} = require('../middleware/documentPhotoAuthorization');
const { AppError } = require('../middleware/errorHandler');
const {
  ROLE_ID,
  VALID_ROLE_IDS,
  ADMIN_EQUIVALENT_ROLE_IDS,
} = require('../constants/roles');

const router = Router();

/**
 * Pre-guard executed BEFORE Multer memory/disk upload middlewares.
 * Rejects unknown roles and read-only Staff divisions (e.g. Direksi, division_id = 10)
 * with 403 FORBIDDEN before any file bytes are buffered in memory or written to disk.
 */
async function requireDocumentUploadCapability(req, _res, next) {
  try {
    await documentService.assertDocumentUploadCapability(req.user);
    return next();
  } catch (err) {
    return next(err);
  }
}

// Dedicated in-memory storage for on-demand description suggestion (Module 10).
// Files are buffered strictly in RAM and NEVER written to disk, preventing orphan files.
const memoryMulter = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB limit
  },
}).single('file');

function memoryUploadMiddleware(req, res, next) {
  memoryMulter(req, res, (err) => {
    if (!err) {
      return next();
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(
          new AppError(
            'VALIDATION_ERROR',
            400,
            'Ukuran berkas melebihi batas maksimum 25 MB.',
            [{ field: 'file', message: 'Ukuran berkas maksimal adalah 25 MB.' }]
          )
        );
      }
      return next(new AppError('VALIDATION_ERROR', 400, `Kesalahan unggah: ${err.message}`));
    }
    next(err);
  });
}

// GET /api/documents — Catalog list with filters and pagination
router.get('/', authenticate, requireRole(...VALID_ROLE_IDS), documentController.getDocuments);

// GET /api/documents/search — Dedicated hybrid search endpoint (TF-IDF & Cosine Similarity)
router.get('/search', authenticate, requireRole(...VALID_ROLE_IDS), documentController.searchDocuments);

// GET /api/documents/trash — Paginated list of soft-deleted documents (Super Admin only)
// CRITICAL: Registered BEFORE /:id to prevent URL shadowing
router.get(
  '/trash',
  authenticate,
  requireRole(ROLE_ID.SUPER_ADMIN),
  documentController.getTrashDocuments
);

// POST /api/documents/suggest-description — Suggest document description via extractive summarization (Module 10)
// Pre-guard enforces Admin/Super Admin or upload-capable Staff division BEFORE buffering file in memory.
router.post(
  '/suggest-description',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  requireDocumentUploadCapability,
  memoryUploadMiddleware,
  documentController.suggestDescription
);

// POST /api/documents/reindex-corpus — Controlled full-corpus reindex (Admin & Super Admin only)
router.post(
  '/reindex-corpus',
  authenticate,
  requireRole(...ADMIN_EQUIVALENT_ROLE_IDS),
  documentController.reindexCorpus
);

// POST /api/documents — Upload new document with Multer file validation
// Pre-guard blocks read-only Staff divisions (e.g. Direksi) BEFORE Multer writes temp file to disk.
router.post(
  '/',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  requireDocumentUploadCapability,
  uploadMiddleware,
  documentController.uploadDocument
);

// GET /api/documents/:id — Document metadata detail
router.get('/:id', authenticate, requireRole(...VALID_ROLE_IDS), documentController.getDocumentById);

// GET /api/documents/:id/audit-trail — Document lifecycle audit trail
router.get(
  '/:id/audit-trail',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  documentController.getDocumentAuditTrail
);

// GET /api/documents/:id/download — Safe file download
router.get(
  '/:id/download',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  documentController.downloadDocument
);

// GET /api/documents/:id/preview — Safe file streaming / Google Drive preview
router.get(
  '/:id/preview',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  documentController.previewDocument
);

// Document Photo Sub-Resource Endpoints (Tahap 3B.3)
// GET /api/documents/:id/photos — List photos for an active document
router.get(
  '/:id/photos',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  requireDocumentPhotoAccess,
  documentPhotoController.getPhotos
);

// GET /api/documents/:id/photos/:photoId — Stream authenticated binary image
router.get(
  '/:id/photos/:photoId',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  requireDocumentPhotoAccess,
  documentPhotoController.getPhotoBinary
);

// POST /api/documents/:id/photos — Upload photos (Pre-Multer authorization guard)
router.post(
  '/:id/photos',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  requireDocumentPhotoMutation,
  documentPhotoUploadMiddleware,
  documentPhotoController.uploadPhotos
);

// DELETE /api/documents/:id/photos/:photoId — Delete photo from an active document
router.delete(
  '/:id/photos/:photoId',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  requireDocumentPhotoMutation,
  documentPhotoController.deletePhoto
);

// PATCH /api/documents/:id — Edit document metadata
router.patch('/:id', authenticate, requireRole(...VALID_ROLE_IDS), documentController.updateDocument);

// PUT /api/documents/:id/file — Replace document physical file in-place (Admin & Super Admin only)
router.put(
  '/:id/file',
  authenticate,
  requireRole(...ADMIN_EQUIVALENT_ROLE_IDS),
  uploadMiddleware,
  documentController.replaceDocumentFile
);

// POST /api/documents/:id/file — Alias for PUT /api/documents/:id/file
router.post(
  '/:id/file',
  authenticate,
  requireRole(...ADMIN_EQUIVALENT_ROLE_IDS),
  uploadMiddleware,
  documentController.replaceDocumentFile
);

// DELETE /api/documents/:id — Document soft deletion (Admin & Super Admin only)
router.delete(
  '/:id',
  authenticate,
  requireRole(...ADMIN_EQUIVALENT_ROLE_IDS),
  documentController.deleteDocument
);

// POST /api/documents/:id/restore — Restore soft-deleted document from Trash (Super Admin only)
router.post(
  '/:id/restore',
  authenticate,
  requireRole(ROLE_ID.SUPER_ADMIN),
  documentController.restoreDocument
);

// POST /api/documents/:id/index — Re-index document through search service
router.post(
  '/:id/index',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  documentController.reindexDocument
);

module.exports = router;
