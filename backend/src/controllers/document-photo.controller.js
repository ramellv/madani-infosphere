'use strict';

/**
 * controllers/document-photo.controller.js
 * HTTP controllers for Document Photo sub-resource endpoints (Tahap 3B.3).
 *
 * Endpoints handled:
 *   GET    /api/documents/:id/photos           — List photos for a document
 *   GET    /api/documents/:id/photos/:photoId  — Stream authenticated binary image
 *   POST   /api/documents/:id/photos           — Upload new photos (up to 5 per document)
 *   DELETE /api/documents/:id/photos/:photoId  — Delete a specific photo
 */

const path = require('path');
const fs = require('fs');
const env = require('../config/env');
const documentPhotoService = require('../services/document-photo.service');
const { AppError } = require('../middleware/errorHandler');

/**
 * Maps database photo record to clean public DTO.
 * Explicitly excludes internal server filesystem paths and server internals.
 *
 * @param {object} photo
 * @returns {object}
 */
function toPublicPhotoDto(photo) {
  if (!photo) return null;

  return {
    photo_id: Number(photo.photo_id),
    document_id: Number(photo.document_id),
    file_name: photo.file_name,
    file_type: photo.file_type,
    file_size: Number(photo.file_size),
    created_at: photo.created_at,
    url: `/api/documents/${photo.document_id}/photos/${photo.photo_id}`,
  };
}

/**
 * GET /api/documents/:id/photos
 * Retrieves metadata list of photos attached to an active document.
 */
async function getPhotos(req, res, next) {
  try {
    const documentId = parseInt(req.params.id, 10);
    const photos = await documentPhotoService.listPhotos(documentId);

    res.status(200).json({
      data: photos.map(toPublicPhotoDto),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/documents/:id/photos/:photoId
 * Streams authenticated binary image with secure headers and path traversal prevention.
 */
async function getPhotoBinary(req, res, next) {
  try {
    const documentId = parseInt(req.params.id, 10);
    const photoId = parseInt(req.params.photoId, 10);

    if (!Number.isInteger(photoId) || photoId <= 0) {
      throw new AppError('VALIDATION_ERROR', 400, 'ID foto tidak valid.');
    }

    const photo = await documentPhotoService.getPhotoById(documentId, photoId);

    const uploadRoot = path.resolve(env.upload.dir);
    const absolutePath = path.resolve(uploadRoot, photo.file_path);
    const relativeToRoot = path.relative(uploadRoot, absolutePath);

    // Path traversal safety check
    if (
      !relativeToRoot ||
      relativeToRoot === '..' ||
      relativeToRoot.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relativeToRoot)
    ) {
      throw new AppError('FORBIDDEN', 403, 'Akses berkas tidak valid.');
    }

    // Verify physical file exists on disk
    try {
      await fs.promises.access(absolutePath, fs.constants.R_OK);
    } catch {
      throw new AppError('NOT_FOUND', 404, 'Berkas fisik foto tidak ditemukan di server.');
    }

    const stats = await fs.promises.stat(absolutePath);
    const encodedFileName = encodeURIComponent(photo.file_name);

    res.setHeader('Content-Type', photo.file_type || 'image/jpeg');
    res.setHeader('Content-Length', stats.size);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'private, no-cache, no-transform');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodedFileName}"; filename*=UTF-8''${encodedFileName}`
    );

    res.sendFile(absolutePath, (err) => {
      if (err) {
        if (!res.headersSent) {
          return next(err);
        }
        console.error(`[STREAM_ERROR] Gagal streaming foto ${photoId}: ${err.message}`);
      }
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/documents/:id/photos
 * Uploads one or more photos to an active document.
 */
async function uploadPhotos(req, res, next) {
  try {
    const documentId = parseInt(req.params.id, 10);

    if (!req.files || !Array.isArray(req.files) || req.files.length === 0) {
      throw new AppError('VALIDATION_ERROR', 400, 'Minimal 1 berkas foto wajib diunggah.', [
        { field: 'photos', message: 'Minimal 1 berkas foto wajib diunggah.' },
      ]);
    }

    const actor = req.user ? { ...(req.authSafeUser || {}), ...req.user } : (req.authSafeUser || null);
    const requestContext = {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    };

    const createdPhotos = await documentPhotoService.addPhotos(documentId, req.files, actor, requestContext);

    res.status(201).json({
      data: createdPhotos.map(toPublicPhotoDto),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/documents/:id/photos/:photoId
 * Deletes a single photo attached to an active document.
 */
async function deletePhoto(req, res, next) {
  try {
    const documentId = parseInt(req.params.id, 10);
    const photoId = parseInt(req.params.photoId, 10);

    if (!Number.isInteger(photoId) || photoId <= 0) {
      throw new AppError('VALIDATION_ERROR', 400, 'ID foto tidak valid.');
    }

    const actor = req.user ? { ...(req.authSafeUser || {}), ...req.user } : (req.authSafeUser || null);
    const requestContext = {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    };

    const result = await documentPhotoService.deletePhoto(documentId, photoId, actor, requestContext);

    res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  toPublicPhotoDto,
  getPhotos,
  getPhotoBinary,
  uploadPhotos,
  deletePhoto,
};

