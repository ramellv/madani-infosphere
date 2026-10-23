'use strict';

/**
 * middleware/meetingUpload.js
 * Multer configuration and multi-layer file validation for Weekly Meeting photos (Module 7).
 *
 * Rules:
 * - Allowed formats: JPG, JPEG, PNG, WebP (SVG and others strictly rejected)
 * - Size limit: 5 MB per file
 * - Max files: 5 files per request
 * - Safe file naming: UUID v4 + sanitized extension
 * - Target directory: backend/uploads/meetings/YYYY/
 * - Magic bytes verification: binary header inspection prevents MIME/extension spoofing
 */

const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const env = require('../config/env');
const { AppError } = require('./errorHandler');

const ALLOWED_MIME_TYPES = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
};

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_PHOTO_COUNT = 5;

const storage = multer.diskStorage({
  destination: function (req, _file, cb) {
    const year = new Date().getUTCFullYear().toString();
    const uploadRoot = path.resolve(env.upload.dir);
    const destDir = path.join(uploadRoot, 'meetings', year);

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
          message: `Berkas '${file.originalname}' dengan ekstensi '${ext}' atau MIME '${mime}' tidak didukung.`,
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
 * @returns {Promise<boolean>} True if magic bytes match allowed image types
 */
async function validateImageMagicBytes(filePath) {
  let fileHandle;
  try {
    fileHandle = await fs.promises.open(filePath, 'r');
    const buffer = Buffer.alloc(12);
    const { bytesRead } = await fileHandle.read(buffer, 0, 12, 0);

    if (bytesRead < 4) {
      return false;
    }

    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return true;
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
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

    // WebP: 52 49 46 46 (RIFF) at 0..3 and 57 45 42 50 (WEBP) at 8..11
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
      await fileHandle.close().catch(() => {});
    }
  }
}

/**
 * Safely removes a list of uploaded files from disk.
 *
 * @param {Array<object>} files Multer file objects
 */
async function cleanupUploadedFiles(files) {
  if (!files || !Array.isArray(files) || files.length === 0) {
    return;
  }

  for (const file of files) {
    const targetPath = file.path || file.absolutePath;
    if (targetPath && fs.existsSync(targetPath)) {
      try {
        await fs.promises.unlink(targetPath);
      } catch (err) {
        console.error(`[CLEANUP_FAILED][ORPHAN_FILE] Path: ${targetPath}, Error: ${err.message}`);
      }
    }
  }
}

/**
 * Middleware handling Multer array upload and subsequent magic byte verification.
 */
function meetingUploadMiddleware(req, res, next) {
  uploadArray(req, res, async (err) => {
    if (err) {
      // Clean up any files that were partially written to disk before the error occurred
      const filesToClean = Array.isArray(req.files) ? req.files : (req.file ? [req.file] : []);
      if (filesToClean.length > 0) {
        try {
          await cleanupUploadedFiles(filesToClean);
        } catch (cleanupErr) {
          console.error(`[CLEANUP_FAILED] Gagal membersihkan berkas saat upload error: ${cleanupErr.message}`);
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
              'Jumlah berkas foto melebihi batas maksimum 5 foto per pertemuan.',
              [
                {
                  field: 'photos',
                  message: 'Maksimal 5 foto per pertemuan.',
                },
              ]
            )
          );
        }
        return next(new AppError('VALIDATION_ERROR', 400, `Kesalahan unggah foto: ${err.message}`));
      }
      return next(err);
    }

    // If files were uploaded, verify magic bytes signature for each file
    if (req.files && Array.isArray(req.files) && req.files.length > 0) {
      for (const file of req.files) {
        const isValidSignature = await validateImageMagicBytes(file.path);
        if (!isValidSignature) {
          // Unlink all files uploaded in this request immediately
          await cleanupUploadedFiles(req.files);
          return next(
            new AppError(
              'VALIDATION_ERROR',
              400,
              `Berkas '${file.originalname}' bukan merupakan berkas gambar yang valid (signature/magic bytes tidak sesuai).`,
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
  meetingUploadMiddleware,
  validateImageMagicBytes,
  cleanupUploadedFiles,
  MAX_PHOTO_BYTES,
  MAX_PHOTO_COUNT,
  ALLOWED_EXTENSIONS,
};
