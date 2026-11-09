'use strict';

/**
 * middleware/documentPhotoUpload.js
 * Multer configuration and multi-layer file validation for Document Photo attachments (Tahap 3B.1).
 *
 * Rules:
 * - Allowed formats: JPG, JPEG, PNG, WebP (SVG and other formats strictly rejected)
 * - Size limit: 5 MB (5,242,880 bytes) per file
 * - Max files: 5 files per request
 * - Safe file naming: UUID v4 + sanitized lowercase extension
 * - Target directory: backend/uploads/documents/photos/YYYY/
 * - Magic bytes verification: binary header inspection prevents MIME/extension spoofing
 * - Atomic cleanup: unlinks all uploaded files if any validation or error occurs
 */

const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const env = require('../config/env');
const { AppError } = require('./errorHandler');

const ALLOWED_MIME_TYPES = Object.freeze({
  'image/jpeg': Object.freeze(['.jpg', '.jpeg']),
  'image/png': Object.freeze(['.png']),
  'image/webp': Object.freeze(['.webp']),
});

const ALLOWED_EXTENSIONS = Object.freeze(new Set(['.jpg', '.jpeg', '.png', '.webp']));
const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_PHOTO_COUNT = 5;

const storage = multer.diskStorage({
  destination: function (_req, _file, cb) {
    const year = new Date().getUTCFullYear().toString();
    const uploadRoot = path.resolve(env.upload.dir);
    const destDir = path.join(uploadRoot, 'documents', 'photos', year);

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
      'Format berkas foto tidak didukung. Format yang diizinkan: JPG, JPEG, PNG, WebP.',
      [
        {
          field: 'photos',
          message: `Berkas '${file.originalname}' dengan ekstensi '${ext}' atau MIME '${mime}' tidak didukung. Format yang diizinkan: JPG, JPEG, PNG, WebP. SVG dan format lainnya ditolak.`,
        },
      ]
    )
  );
}

const multerInstance = multer({
  storage,
  limits: {
    fileSize: MAX_PHOTO_BYTES,
    files: MAX_PHOTO_COUNT,
  },
  fileFilter,
});

const uploadArray = multerInstance.array('photos', MAX_PHOTO_COUNT);

/**
 * Inspects binary magic bytes of an uploaded image file without external dependencies.
 *
 * @param {string} filePath Absolute path to file on disk
 * @returns {Promise<boolean>} True if magic bytes match allowed image types (JPEG, PNG, WebP)
 */
async function validateImageMagicBytes(filePath) {
  if (!filePath || typeof filePath !== 'string') {
    return false;
  }

  let fileHandle;
  try {
    fileHandle = await fs.promises.open(filePath, 'r');
    const buffer = Buffer.alloc(12);
    const { bytesRead } = await fileHandle.read(buffer, 0, 12, 0);

    if (bytesRead < 4) {
      return false;
    }

    // JPEG signature: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return true;
    }

    // PNG signature: 89 50 4E 47 0D 0A 1A 0A
    if (
      bytesRead >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return true;
    }

    // WebP signature: 52 49 46 46 (RIFF) at 0..3 and 57 45 42 50 (WEBP) at 8..11
    if (
      bytesRead >= 12 &&
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer[8] === 0x57 &&
      buffer[9] === 0x45 &&
      buffer[10] === 0x42 &&
      buffer[11] === 0x50
    ) {
      return true;
    }

    return false;
  } catch {
    return false;
  } finally {
    if (fileHandle) {
      await fileHandle.close().catch(() => { });
    }
  }
}

/**
 * Safely removes a list of uploaded files from disk.
 *
 * @param {Array<object>} files Multer file objects or objects with path/absolutePath
 */
async function cleanupUploadedFiles(files) {
  if (!files || !Array.isArray(files) || files.length === 0) {
    return;
  }

  for (const file of files) {
    const targetPath = file.path || file.absolutePath;
    if (targetPath) {
      try {
        if (fs.existsSync(targetPath)) {
          await fs.promises.unlink(targetPath);
        }
      } catch (err) {
        if (err.code !== 'ENOENT') {
          console.error(`[CLEANUP_FAILED][ORPHAN_FILE] Path: ${targetPath}, Error: ${err.message}`);
        }
      }
    }
  }
}

/**
 * Middleware handling Multer array upload and subsequent magic byte verification for document photos.
 */
function documentPhotoUploadMiddleware(req, res, next) {
  // If request is not multipart/form-data, skip Multer and let subsequent handlers validate
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    return next();
  }

  uploadArray(req, res, async (err) => {
    if (err) {
      // Clean up any files partially written before the error
      const filesToClean = Array.isArray(req.files) ? req.files : (req.file ? [req.file] : []);
      if (filesToClean.length > 0) {
        try {
          await cleanupUploadedFiles(filesToClean);
        } catch (cleanupErr) {
          console.error(`[CLEANUP_FAILED] Gagal membersihkan berkas foto saat upload error: ${cleanupErr.message}`);
        }
      }

      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new AppError(
              'VALIDATION_ERROR',
              400,
              'Ukuran berkas melebihi batas maksimum 5 MB per foto.',
              [
                {
                  field: 'photos',
                  message: 'Ukuran berkas foto maksimal adalah 5 MB.',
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
              'Jumlah berkas foto melebihi batas maksimum 5 foto per unggahan.',
              [
                {
                  field: 'photos',
                  message: 'Maksimal 5 foto per unggahan.',
                },
              ]
            )
          );
        }
        return next(new AppError('VALIDATION_ERROR', 400, `Kesalahan unggah foto: ${err.message}`));
      }
      return next(err);
    }

    // If files were uploaded, verify binary magic bytes for each file
    if (req.files && Array.isArray(req.files) && req.files.length > 0) {
      for (const file of req.files) {
        const isValidSignature = await validateImageMagicBytes(file.path);
        if (!isValidSignature) {
          // Immediately delete all files in the batch to avoid orphan files
          await cleanupUploadedFiles(req.files);
          return next(
            new AppError(
              'VALIDATION_ERROR',
              400,
              `Berkas '${file.originalname}' bukan merupakan berkas gambar yang valid (signature/magic bytes tidak sesuai). Format yang diizinkan: JPG, JPEG, PNG, WebP.`,
              [
                {
                  field: 'photos',
                  message: `Signature gambar tidak valid untuk '${file.originalname}'.`,
                },
              ]
            )
          );
        }
      }
    }

    next();
  });
}

module.exports = {
  documentPhotoUploadMiddleware,
  validateImageMagicBytes,
  cleanupUploadedFiles,
  MAX_PHOTO_BYTES,
  MAX_PHOTO_COUNT,
  ALLOWED_EXTENSIONS,
  ALLOWED_MIME_TYPES,
};

