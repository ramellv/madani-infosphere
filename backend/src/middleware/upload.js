'use strict';

/**
 * middleware/upload.js
 * Multer configuration and file upload middleware (Module 2).
 *
 * Rules:
 * - Allowed formats: PDF, DOCX, CSV, XLSX, PPTX
 * - Size limit: env.upload.maxMb (default 25 MB)
 * - Safe file naming: UUID v4 + extension
 * - Target directory: backend/uploads/documents/YYYY/
 */

const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const env = require('../config/env');
const { AppError } = require('./errorHandler');

// Allowed MIME types mapped to valid extensions
const ALLOWED_MIME_TYPES = {
  'application/pdf': ['.pdf'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'text/csv': ['.csv'],
  'application/csv': ['.csv'],
  'text/plain': ['.csv'], // Windows / browsers often send CSV as text/plain
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
};

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.csv', '.xlsx', '.pptx']);

const storage = multer.diskStorage({
  destination: function (req, _file, cb) {
    const year = new Date().getUTCFullYear().toString();
    const uploadRoot = path.resolve(env.upload.dir);
    const destDir = path.join(uploadRoot, 'documents', year);

    // Ensure directory exists synchronously/safely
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
      'Format berkas tidak didukung. Format yang diizinkan: PDF, DOCX, CSV, XLSX, PPTX.',
      [
        {
          field: 'file',
          message: `Ekstensi '${ext}' atau MIME '${mime}' tidak didukung.`,
        },
      ]
    )
  );
}

const maxBytes = env.upload.maxMb * 1024 * 1024;

const multerInstance = multer({
  storage,
  limits: {
    fileSize: maxBytes,
  },
  fileFilter,
});

const uploadSingle = multerInstance.single('file');

/**
 * Wrapper middleware to intercept Multer errors and convert them to standard AppError.
 */
function uploadMiddleware(req, res, next) {
  // If request is not multipart/form-data (e.g. application/json for external documents), skip Multer
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    return next();
  }

  uploadSingle(req, res, (err) => {
    if (!err) {
      return next();
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(
          new AppError(
            'VALIDATION_ERROR',
            400,
            `Ukuran berkas melebihi batas maksimum ${env.upload.maxMb} MB.`,
            [
              {
                field: 'file',
                message: `Ukuran berkas maksimal adalah ${env.upload.maxMb} MB.`,
              },
            ]
          )
        );
      }
      return next(new AppError('VALIDATION_ERROR', 400, `Kesalahan unggah: ${err.message}`));
    }

    // AppError from fileFilter or unexpected error
    next(err);
  });
}

module.exports = {
  uploadMiddleware,
  ALLOWED_EXTENSIONS,
};
