'use strict';

/**
 * routes/document.routes.js
 * Express routing for documents endpoints (Module 2).
 *
 *   GET    /api/documents          — catalog list (all authenticated)
 *   POST   /api/documents          — upload new document (Admin / Staff within division)
 *   GET    /api/documents/:id      — document detail (all authenticated)
 *   GET    /api/documents/:id/download — download file (all authenticated)
 *   PATCH  /api/documents/:id      — edit metadata (Admin / owner Staff within division)
 *   DELETE /api/documents/:id      — delete document (Admin only)
 */

const { Router } = require('express');
const multer = require('multer');
const documentController = require('../controllers/document.controller');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { uploadMiddleware } = require('../middleware/upload');
const { AppError } = require('../middleware/errorHandler');
const { ROLE_ID } = require('../constants/roles');

const router = Router();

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
router.get('/', authenticate, documentController.getDocuments);

// GET /api/documents/search — Dedicated hybrid search endpoint (TF-IDF & Cosine Similarity)
router.get('/search', authenticate, documentController.searchDocuments);

// POST /api/documents/suggest-description — Suggest document description via extractive summarization (Module 10)
router.post(
  '/suggest-description',
  authenticate,
  memoryUploadMiddleware,
  documentController.suggestDescription
);

// POST /api/documents/reindex-corpus — Controlled full-corpus reindex (Admin only)
router.post('/reindex-corpus', authenticate, requireRole(ROLE_ID.ADMIN), documentController.reindexCorpus);

// POST /api/documents — Upload new document with Multer file validation
router.post('/', authenticate, uploadMiddleware, documentController.uploadDocument);


// GET /api/documents/:id — Document metadata detail
router.get('/:id', authenticate, documentController.getDocumentById);

// GET /api/documents/:id/download — Safe file download
router.get('/:id/download', authenticate, documentController.downloadDocument);

// PATCH /api/documents/:id — Edit document metadata
router.patch('/:id', authenticate, documentController.updateDocument);

// DELETE /api/documents/:id — Admin-only document deletion
router.delete('/:id', authenticate, requireRole(ROLE_ID.ADMIN), documentController.deleteDocument);

// POST /api/documents/:id/index — Re-index document through search service
router.post('/:id/index', authenticate, documentController.reindexDocument);

module.exports = router;
