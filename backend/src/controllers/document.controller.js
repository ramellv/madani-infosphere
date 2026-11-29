'use strict';

/**
 * controllers/document.controller.js
 * HTTP controllers for documents endpoints (Module 2).
 */

const path = require('path');
const documentService = require('../services/document.service');
const searchService = require('../services/search.service');
const { AppError } = require('../middleware/errorHandler');


/**
 * GET /api/documents
 */
async function getDocuments(req, res, next) {
  try {
    const result = await documentService.getDocuments(req.query);

    res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/documents/trash
 * Retrieves paginated list of soft-deleted documents (Super Admin only).
 */
async function getTrashDocuments(req, res, next) {
  try {
    const result = await documentService.getTrashDocuments({
      ...req.query,
      user: req.user ? { ...(req.authSafeUser || {}), ...req.user } : (req.authSafeUser || null),
    });

    res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/documents
 */
async function uploadDocument(req, res, next) {
  try {
    const result = await documentService.uploadDocument({
      user: req.user ? { ...(req.authSafeUser || {}), ...req.user } : (req.authSafeUser || null),
      file: req.file,
      body: req.body,
      requestContext: {
        ip: req.ip,
        userAgent: req.headers['user-agent'],
      },
    });

    res.status(201).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/documents/:id
 */
async function getDocumentById(req, res, next) {
  try {
    const documentId = parseInt(req.params.id, 10);
    const result = await documentService.getDocumentById(documentId);

    res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/documents/:id/audit-trail
 * Retrieves chronological lifecycle audit trail for a document.
 */
async function getDocumentAuditTrail(req, res, next) {
  try {
    const documentId = parseInt(req.params.id, 10);
    const user = req.user ? { ...(req.authSafeUser || {}), ...req.user } : (req.authSafeUser || null);
    const trail = await documentService.getDocumentAuditTrail(documentId, user);

    res.status(200).json({
      data: trail,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/documents/:id/download
 */
async function downloadDocument(req, res, next) {
  try {
    const documentId = parseInt(req.params.id, 10);
    const downloadInfo = await documentService.getDocumentForDownload(documentId);

    if (downloadInfo.isExternal && downloadInfo.externalUrl) {
      return res.redirect(302, downloadInfo.externalUrl);
    }

    const { absolutePath, fileName, fileType, fileSize, title, module: docModule } =
      downloadInfo;

    const encodedFileName = encodeURIComponent(fileName);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodedFileName}"; filename*=UTF-8''${encodedFileName}`
    );
    res.setHeader('Content-Type', fileType);
    res.setHeader('Content-Length', fileSize);

    res.sendFile(absolutePath, (err) => {
      if (err) {
        if (!res.headersSent) {
          return next(err);
        }
        console.error('[download] Streaming berkas dibatalkan atau koneksi terputus:', err.message);
        return;
      }
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/documents/:id/preview
 * Streams document file inline for in-browser preview or provides Google Drive embed preview URL.
 */
async function previewDocument(req, res, next) {
  try {
    const documentId = parseInt(req.params.id, 10);
    const previewInfo = await documentService.getDocumentForPreview(documentId);

    // Handle Google Drive documents
    if (previewInfo.isExternal && previewInfo.sourceType === 'google_drive') {
      const wantsJson =
        (req.headers.accept && req.headers.accept.includes('application/json')) ||
        req.query.format === 'json';

      if (wantsJson) {
        return res.status(200).json({
          data: {
            source_type: 'google_drive',
            preview_url: previewInfo.previewUrl,
            external_url: previewInfo.externalUrl,
            title: previewInfo.title,
            module: previewInfo.module,
          },
        });
      }

      return res.redirect(302, previewInfo.previewUrl);
    }

    const { absolutePath, fileName, fileType, fileSize } = previewInfo;

    const encodedFileName = encodeURIComponent(fileName);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodedFileName}"; filename*=UTF-8''${encodedFileName}`
    );
    res.setHeader('Content-Type', fileType);
    res.setHeader('Content-Length', fileSize);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    res.sendFile(absolutePath, (err) => {
      if (err) {
        if (!res.headersSent) {
          return next(err);
        }
        console.error('[preview] Streaming berkas dibatalkan atau koneksi terputus:', err.message);
        return;
      }
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/documents/:id
 */
async function updateDocument(req, res, next) {
  try {
    const documentId = parseInt(req.params.id, 10);
    const result = await documentService.updateDocument({
      documentId,
      user: req.user ? { ...(req.authSafeUser || {}), ...req.user } : (req.authSafeUser || null),
      body: req.body,
      requestContext: {
        ip: req.ip,
        userAgent: req.headers['user-agent'],
      },
    });

    res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/documents/:id
 */
async function deleteDocument(req, res, next) {
  try {
    const documentId = parseInt(req.params.id, 10);
    const result = await documentService.deleteDocument({
      documentId,
      user: req.user ? { ...(req.authSafeUser || {}), ...req.user } : (req.authSafeUser || null),
      requestContext: {
        ip: req.ip,
        userAgent: req.headers['user-agent'],
      },
    });

    res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/documents/:id/restore
 * Restores a soft-deleted document from Trash (Super Admin only).
 */
async function restoreDocument(req, res, next) {
  try {
    const documentId = parseInt(req.params.id, 10);
    const result = await documentService.restoreDocument({
      documentId,
      user: req.user ? { ...(req.authSafeUser || {}), ...req.user } : (req.authSafeUser || null),
      requestContext: {
        ip: req.ip,
        userAgent: req.headers['user-agent'],
      },
    });

    res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/documents/:id/index
 */
async function reindexDocument(req, res, next) {
  try {
    const documentId = parseInt(req.params.id, 10);
    const result = await documentService.reindexDocument({
      documentId,
      user: req.user,
    });

    res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/documents/:id/file
 * Replaces the physical file of an existing document in-place (Admin & Super Admin only).
 */
async function replaceDocumentFile(req, res, next) {
  try {
    const documentId = parseInt(req.params.id, 10);
    const result = await documentService.replaceDocumentFile({
      documentId,
      user: req.user ? { ...(req.authSafeUser || {}), ...req.user } : (req.authSafeUser || null),
      file: req.file,
      requestContext: {
        ip: req.ip,
        userAgent: req.headers['user-agent'],
      },
    });

    res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/documents/search
 */
async function searchDocuments(req, res, next) {
  try {
    const result = await documentService.searchDocuments(req.query);

    res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/documents/reindex-corpus (Admin only)
 */
async function reindexCorpus(req, res, next) {
  try {
    const result = await documentService.reindexCorpus({
      user: req.user,
      module: req.body?.module,
    });

    res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/documents/suggest-description
 * On-demand description suggestion endpoint via extractive summarization (Module 10).
 * Validates file buffer in memory, checks extension, MIME, signature, and queries search service.
 * Does NOT persist document in database or trigger indexing.
 */
async function suggestDescription(req, res, next) {
  try {
    // Defense-in-depth: validate upload capability before processing file buffer
    await documentService.assertDocumentUploadCapability(req.user);

    if (!req.file || !req.file.buffer) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        'Berkas wajib diunggah untuk pembuatan saran deskripsi.',
        [{ field: 'file', message: 'Berkas tidak ditemukan dalam permintaan.' }]
      );
    }

    if (req.file.size === 0 || req.file.buffer.length === 0) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        'Berkas yang diunggah kosong (0 byte).',
        [{ field: 'file', message: 'Ukuran berkas tidak boleh 0 byte.' }]
      );
    }

    const MAX_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
    if (req.file.size > MAX_SIZE_BYTES || req.file.buffer.length > MAX_SIZE_BYTES) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        'Ukuran berkas melebihi batas maksimum 25 MB.',
        [{ field: 'file', message: 'Ukuran berkas maksimal adalah 25 MB.' }]
      );
    }

    const ext = path.extname(req.file.originalname || '').toLowerCase();
    const ALLOWED_SUMMARIZE_EXTENSIONS = ['.pdf', '.docx', '.csv'];
    if (!ALLOWED_SUMMARIZE_EXTENSIONS.includes(ext)) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        'Format berkas tidak didukung untuk saran deskripsi. Format yang didukung: PDF, DOCX, CSV.',
        [{ field: 'file', message: `Ekstensi '${ext}' tidak didukung.` }]
      );
    }

    const mime = (req.file.mimetype || '').toLowerCase();
    const ALLOWED_MIME_MAP = {
      '.pdf': [
        'application/pdf',
        'application/x-pdf',
        'application/acrobat',
        'applications/vnd.pdf',
        'text/pdf',
        'application/octet-stream',
      ],
      '.docx': [
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/zip',
        'application/x-zip-compressed',
        'application/msword',
        'application/octet-stream',
      ],
      '.csv': [
        'text/csv',
        'application/csv',
        'text/plain',
        'application/vnd.ms-excel',
        'text/comma-separated-values',
        'text/x-csv',
        'application/x-csv',
        'application/octet-stream',
      ],
    };

    const allowedMimes = ALLOWED_MIME_MAP[ext] || [];
    if (mime && allowedMimes.length > 0 && !allowedMimes.includes(mime)) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        `MIME type '${mime}' tidak sesuai dengan ekstensi berkas '${ext}'.`,
        [{ field: 'file', message: `Tipe MIME '${mime}' tidak valid untuk berkas ${ext}.` }]
      );
    }

    // File signature & structural content anti-spoofing check
    const buffer = req.file.buffer;
    let isSignatureValid = false;

    if (ext === '.pdf') {
      // Per ISO 32000-1 § 7.5.2, %PDF- token can appear anywhere in the first 1024 bytes
      const header = buffer.subarray(0, Math.min(1024, buffer.length)).toString('latin1');
      isSignatureValid = header.includes('%PDF-');
    } else if (ext === '.docx') {
      // Must be a valid PK ZIP container (0x50, 0x4b, 0x03, 0x04) AND contain OpenXML markers
      const isZip =
        buffer.length >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        buffer[2] === 0x03 &&
        buffer[3] === 0x04;
      const hasOpenXmlMarkers =
        buffer.includes(Buffer.from('[Content_Types].xml')) ||
        buffer.includes(Buffer.from('word/'));
      isSignatureValid = isZip && hasOpenXmlMarkers;
    } else if (ext === '.csv') {
      // 1. Check for UTF-16 BOM (unsupported by Python text extractor)
      if (buffer.length >= 2) {
        const isUtf16Le = buffer[0] === 0xff && buffer[1] === 0xfe;
        const isUtf16Be = buffer[0] === 0xfe && buffer[1] === 0xff;
        if (isUtf16Le || isUtf16Be) {
          throw new AppError(
            'VALIDATION_ERROR',
            400,
            'Berkas CSV menggunakan encoding UTF-16 yang tidak didukung. Harap simpan berkas dengan encoding UTF-8.',
            [{ field: 'file', message: 'Encoding UTF-16 tidak didukung untuk ekstraksi teks CSV.' }]
          );
        }
      }

      // 2. Skip UTF-8 BOM (0xEF, 0xBB, 0xBF) if present
      let offset = 0;
      if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
        offset = 3;
      }

      // 3. Inspect sample for binary null-byte indicator (text files must not contain 0x00)
      const sample = buffer.subarray(offset, Math.min(offset + 1024, buffer.length));
      let hasNullByte = false;
      for (let i = 0; i < sample.length; i++) {
        if (sample[i] === 0x00) {
          hasNullByte = true;
          break;
        }
      }
      isSignatureValid = !hasNullByte;
    }

    if (!isSignatureValid) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        'Konten berkas tidak sesuai dengan tipe berkas yang dinyatakan (magic bytes atau struktur berkas tidak valid).',
        [{ field: 'file', message: 'Tanda tangan atau struktur berkas tidak sesuai dengan ekstensi yang diberikan.' }]
      );
    }

    let result;
    try {
      result = await searchService.summarizeFile({
        fileBuffer: req.file.buffer,
        originalname: req.file.originalname,
        mimetype: req.file.mimetype,
      });
    } catch (err) {
      console.warn('[DOCUMENT_CONTROLLER] Summarize service error:', err.message);
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        503,
        'Layanan ringkasan otomatis sedang tidak tersedia. Anda tetap dapat mengisi deskripsi secara manual.'
      );
    }

    return res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDocuments,
  getTrashDocuments,
  searchDocuments,
  reindexCorpus,
  uploadDocument,
  getDocumentById,
  getDocumentAuditTrail,
  downloadDocument,
  previewDocument,
  updateDocument,
  deleteDocument,
  restoreDocument,
  reindexDocument,
  replaceDocumentFile,
  suggestDescription,
};
