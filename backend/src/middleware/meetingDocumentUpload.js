'use strict';

/**
 * middleware/meetingDocumentUpload.js
 * Multer configuration and multi-layer file validation for Weekly Meeting Document attachments.
 *
 * Rules:
 * - Allowed formats: PDF (.pdf) and Word (.docx)
 * - Size limit: 10 MiB = 10,485,760 bytes per file
 * - Max files: 1 file per request
 * - Safe file naming: UUID v4 + sanitized extension
 * - Target directory: backend/uploads/meetings/docs/YYYY/
 * - PDF validation: %PDF- header signature and %%EOF trailer marker
 * - DOCX validation: yauzl central directory inspection verifying [Content_Types].xml and word/document.xml
 *   (Strictly read-only ZIP inspection, NO disk extraction, limited entries to prevent ZIP-bomb/DoS)
 * - Safe error handling: immediate disk cleanup of temporary uploaded files on error/rejection
 */

const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const yauzl = require('yauzl');
const env = require('../config/env');
const { AppError } = require('./errorHandler');

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MiB = 10,485,760 bytes
const MAX_DOCUMENT_COUNT = 1;

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx']);

const ALLOWED_MIME_TYPES = {
  'application/pdf': ['.pdf'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  // Fallbacks for browsers sending DOCX with generic ZIP or octet-stream MIME
  'application/zip': ['.docx'],
  'application/x-zip-compressed': ['.docx'],
  'application/octet-stream': ['.docx', '.pdf'],
};

const storage = multer.diskStorage({
  destination: function (_req, _file, cb) {
    const year = new Date().getUTCFullYear().toString();
    const uploadRoot = path.resolve(env.upload.dir);
    const destDir = path.join(uploadRoot, 'meetings', 'docs', year);

    fs.mkdir(destDir, { recursive: true }, (err) => {
      if (err) return cb(err);
      cb(null, destDir);
    });
  },
  filename: function (_req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueName = `${crypto.randomUUID()}${ext}`;
    cb(null, uniqueName);
  },
});

function fileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  const mime = file.mimetype;

  const isValidExt = ALLOWED_EXTENSIONS.has(ext);
  const isValidMime = ALLOWED_MIME_TYPES[mime] && ALLOWED_MIME_TYPES[mime].includes(ext);

  if (isValidExt && isValidMime) {
    return cb(null, true);
  }

  cb(
    new AppError(
      'VALIDATION_ERROR',
      400,
      'Format berkas dokumen tidak didukung. Format yang diizinkan: PDF (.pdf) dan Word (.docx).',
      [
        {
          field: 'file',
          message: `Berkas '${file.originalname}' dengan ekstensi '${ext}' atau MIME '${mime}' tidak didukung.`,
        },
      ]
    )
  );
}

const multerInstance = multer({
  storage,
  limits: {
    fileSize: MAX_DOCUMENT_BYTES,
    files: MAX_DOCUMENT_COUNT,
  },
  fileFilter,
});

const uploadSingle = multerInstance.single('file');

/**
 * Validates PDF signature (%PDF-) and EOF trailer marker (%%EOF).
 *
 * @param {string} filePath Absolute path on disk
 * @returns {Promise<boolean>}
 */
async function validatePdfStructure(filePath) {
  let fileHandle;
  try {
    const stats = await fs.promises.stat(filePath);
    if (stats.size < 10) return false;

    fileHandle = await fs.promises.open(filePath, 'r');

    // 1. Check header: %PDF- (0x25, 0x50, 0x44, 0x46, 0x2d)
    const headerBuffer = Buffer.alloc(5);
    await fileHandle.read(headerBuffer, 0, 5, 0);
    const headerStr = headerBuffer.toString('latin1');
    if (headerStr !== '%PDF-') {
      return false;
    }

    // 2. Check EOF marker in last 1024 bytes
    const readLength = Math.min(stats.size, 1024);
    const tailBuffer = Buffer.alloc(readLength);
    const tailOffset = stats.size - readLength;
    await fileHandle.read(tailBuffer, 0, readLength, tailOffset);
    const tailStr = tailBuffer.toString('latin1');
    if (!tailStr.includes('%%EOF')) {
      return false;
    }

    return true;
  } catch {
    return false;
  } finally {
    if (fileHandle) {
      await fileHandle.close().catch(() => {});
    }
  }
}

/**
 * Validates DOCX OpenXML structure using yauzl without extracting contents to disk.
 * Inspects Central Directory to confirm [Content_Types].xml and word/document.xml exist.
 *
 * @param {string} filePath Absolute path on disk
 * @returns {Promise<boolean>}
 */
function validateDocxArchive(filePath) {
  return new Promise((resolve) => {
    let hasContentTypes = false;
    let hasWordDocument = false;
    let entryCount = 0;
    const MAX_ENTRIES = 250; // Guard against zip bombing / resource exhaustion
    let isSettled = false;

    yauzl.open(filePath, { lazyEntries: true, autoClose: true }, (err, zipfile) => {
      if (err || !zipfile) {
        return resolve(false);
      }

      const finish = (result) => {
        if (!isSettled) {
          isSettled = true;
          try {
            zipfile.close();
          } catch {
            // ignore if already closed
          }
          resolve(result);
        }
      };

      zipfile.on('error', () => {
        finish(false);
      });

      zipfile.on('entry', (entry) => {
        entryCount++;
        if (entryCount > MAX_ENTRIES) {
          // Reject zip with excessive entries
          return finish(false);
        }

        const fileName = entry.fileName;
        if (fileName === '[Content_Types].xml') {
          hasContentTypes = true;
        } else if (fileName === 'word/document.xml') {
          hasWordDocument = true;
        }

        // Short-circuit if both essential OpenXML components are confirmed
        if (hasContentTypes && hasWordDocument) {
          return finish(true);
        }

        zipfile.readEntry();
      });

      zipfile.on('end', () => {
        finish(hasContentTypes && hasWordDocument);
      });

      zipfile.readEntry();
    });
  });
}

/**
 * Safely unlinks an uploaded file from disk.
 *
 * @param {object} file Multer file object
 */
async function cleanupUploadedFile(file) {
  if (!file) return;
  const targetPath = file.path || file.absolutePath;
  if (targetPath && fs.existsSync(targetPath)) {
    try {
      await fs.promises.unlink(targetPath);
    } catch (err) {
      console.error(`[CLEANUP_FAILED][ORPHAN_FILE] Path: ${targetPath}, Error: ${err.message}`);
    }
  }
}

/**
 * Express middleware handling Multer single file upload and deep structural verification.
 */
function meetingDocumentUploadMiddleware(req, res, next) {
  uploadSingle(req, res, async (err) => {
    if (err) {
      if (req.file) {
        await cleanupUploadedFile(req.file);
      }

      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new AppError(
              'VALIDATION_ERROR',
              400,
              'Ukuran berkas melebihi batas maksimum 10 MiB per dokumen.',
              [
                {
                  field: 'file',
                  message: 'Ukuran berkas dokumen maksimal adalah 10 MiB.',
                },
              ]
            )
          );
        }
        if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
          return next(
            new AppError(
              'VALIDATION_ERROR',
              400,
              'Hanya diperbolehkan mengunggah satu berkas dokumen.',
              [
                {
                  field: 'file',
                  message: 'Maksimal 1 dokumen per pertemuan.',
                },
              ]
            )
          );
        }
        return next(new AppError('VALIDATION_ERROR', 400, `Kesalahan unggah dokumen: ${err.message}`));
      }
      return next(err);
    }

    // Require file presence
    if (!req.file) {
      return next(
        new AppError(
          'VALIDATION_ERROR',
          400,
          'Berkas dokumen wajib diunggah.',
          [
            {
              field: 'file',
              message: 'Tidak ada berkas yang dipilih.',
            },
          ]
        )
      );
    }

    // Deep binary verification based on file extension
    const ext = path.extname(req.file.originalname).toLowerCase();
    let isValidStructure = false;

    try {
      if (ext === '.pdf') {
        isValidStructure = await validatePdfStructure(req.file.path);
      } else if (ext === '.docx') {
        isValidStructure = await validateDocxArchive(req.file.path);
      }
    } catch {
      isValidStructure = false;
    }

    if (!isValidStructure) {
      await cleanupUploadedFile(req.file);
      const formatName = ext === '.pdf' ? 'PDF' : 'DOCX';
      return next(
        new AppError(
          'VALIDATION_ERROR',
          400,
          `Berkas '${req.file.originalname}' bukan dokumen ${formatName} yang valid (struktur/signature berkas tidak sesuai).`,
          [
            {
              field: 'file',
              message: `Struktur atau signature berkas tidak valid untuk '${req.file.originalname}'.`,
            },
          ]
        )
      );
    }

    next();
  });
}

module.exports = {
  meetingDocumentUploadMiddleware,
  validatePdfStructure,
  validateDocxArchive,
  cleanupUploadedFile,
  MAX_DOCUMENT_BYTES,
  ALLOWED_EXTENSIONS,
};
