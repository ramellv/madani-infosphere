'use strict';

/**
 * controllers/meeting-document.controller.js
 * Express controllers for Weekly Meeting Document endpoints.
 */

const meetingDocumentService = require('../services/meeting-document.service');

/**
 * PUT /api/weekly-meetings/:id/document
 * Uploads first document or replaces existing document (Admin only).
 */
async function putDocument(req, res, next) {
  try {
    const meetingId = parseInt(req.params.id, 10);
    const userId = req.user.user_id;
    const file = req.file;

    const result = await meetingDocumentService.upsertDocument({
      meetingId,
      userId,
      file,
    });

    const statusCode = result.isNew ? 201 : 200;
    const message = result.isNew
      ? 'Dokumen notulensi berhasil diunggah.'
      : 'Dokumen notulensi berhasil diperbarui.';

    res.status(statusCode).json({
      data: {
        ...result.document,
        message,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/weekly-meetings/:id/document/download
 * Streams meeting document as secure attachment (Authenticated Admin & Staff).
 */
async function downloadDocument(req, res, next) {
  try {
    const meetingId = parseInt(req.params.id, 10);
    const { absolutePath, fileName, fileType, fileSize } =
      await meetingDocumentService.getDocumentForDownload(meetingId);

    const encodedFileName = encodeURIComponent(fileName);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodedFileName}"; filename*=UTF-8''${encodedFileName}`
    );
    res.setHeader('Content-Type', fileType);
    res.setHeader('Content-Length', fileSize);
    res.setHeader('Cache-Control', 'private, no-cache, must-revalidate');

    res.sendFile(absolutePath, (err) => {
      if (err && !res.headersSent) {
        return next(err);
      }
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/weekly-meetings/:id/document
 * Deletes meeting document (Admin only).
 */
async function deleteDocument(req, res, next) {
  try {
    const meetingId = parseInt(req.params.id, 10);
    const result = await meetingDocumentService.deleteDocument({
      meetingId,
    });
    res.status(200).json({ data: result });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  putDocument,
  downloadDocument,
  deleteDocument,
};
