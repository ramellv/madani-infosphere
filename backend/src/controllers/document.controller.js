'use strict';

/**
 * controllers/document.controller.js
 * HTTP controllers for documents endpoints (Module 2).
 */

const documentService = require('../services/document.service');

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
 * POST /api/documents
 */
async function uploadDocument(req, res, next) {
  try {
    const result = await documentService.uploadDocument({
      user: req.user,
      file: req.file,
      body: req.body,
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
 * GET /api/documents/:id/download
 */
async function downloadDocument(req, res, next) {
  try {
    const documentId = parseInt(req.params.id, 10);
    const { absolutePath, fileName, fileType, fileSize } =
      await documentService.getDocumentForDownload(documentId);

    const encodedFileName = encodeURIComponent(fileName);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodedFileName}"; filename*=UTF-8''${encodedFileName}`
    );
    res.setHeader('Content-Type', fileType);
    res.setHeader('Content-Length', fileSize);

    res.sendFile(absolutePath);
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
      user: req.user,
      body: req.body,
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

module.exports = {
  getDocuments,
  searchDocuments,
  reindexCorpus,
  uploadDocument,
  getDocumentById,
  downloadDocument,
  updateDocument,
  deleteDocument,
  reindexDocument,
};
