'use strict';

/**
 * services/document.service.js
 * Business logic for document management (Module 2).
 *
 * Rules:
 * - Allowed formats: PDF, DOCX, CSV, XLSX, PPTX
 * - Size limit: env.upload.maxMb (default 25 MB)
 * - Initial index_status: 'pending' (PDF/DOCX/CSV) or 'no_text' (XLSX/PPTX)
 * - Staff can only upload to their division's section
 * - Staff can only edit their own documents in their division's section
 * - Admin can upload/edit across all Program sections
 * - Admin is the only role that can delete documents
 * - Safe file download and non-atomic cleanup on failure
 */

const path = require('path');
const fs = require('fs');
const env = require('../config/env');
const documentRepository = require('../repositories/document.repository');
const sectionRepository = require('../repositories/section.repository');
const categoryRepository = require('../repositories/category.repository');
const tagRepository = require('../repositories/tag.repository');
const userRepository = require('../repositories/user.repository');
const pool = require('../db/pool');
const searchService = require('./search.service');
const { AppError } = require('../middleware/errorHandler');
const { ROLE_ID } = require('../constants/roles');
const { ALLOWED_MODULES, DIVISION_SECTION_PERMISSIONS } = require('../constants/permissions');

const MAX_PAGINATION_LIMIT = 50;

/**
 * Helper to safely delete file if it exists, without throwing.
 *
 * @param {string} filePath
 */
async function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error('[CLEANUP_FAILED][ORPHAN_FILE]', filePath, err.message);
    }
  }
}

/**
 * Retrieves paginated document catalog.
 *
 * @param {object} params
 * @returns {Promise<object>}
 */
async function getDocuments(params) {
  const moduleName = params.module || 'program';
  if (!ALLOWED_MODULES.includes(moduleName)) {
    throw new AppError('VALIDATION_ERROR', 400, 'Modul dokumen tidak valid.', [
      { field: 'module', message: 'Modul dokumen tidak valid.' },
    ]);
  }
  const page = Math.max(1, parseInt(params.page, 10) || 1);
  const rawLimit = parseInt(params.limit, 10) || 10;
  const limit = Math.min(Math.max(1, rawLimit), MAX_PAGINATION_LIMIT);

  const sectionId = params.section_id !== undefined && params.section_id !== ''
    ? parseInt(params.section_id, 10)
    : undefined;
  const categoryId = params.category_id !== undefined && params.category_id !== ''
    ? parseInt(params.category_id, 10)
    : undefined;
  const year = params.year !== undefined && params.year !== ''
    ? parseInt(params.year, 10)
    : undefined;
  const search = params.search ? String(params.search).trim() : undefined;

  // If search query is provided, route through hybrid search engine (TF-IDF & Cosine Similarity)
  if (search) {
    const searchResult = await searchService.searchDocuments({
      query: search,
      module: moduleName,
      sectionId,
      categoryId,
      year,
      page,
      limit,
    });
    if (searchResult && Array.isArray(searchResult.items)) {
      return searchResult;
    }
  }

  const { items, totalItems } = await documentRepository.findAll({
    module: moduleName,
    sectionId,
    categoryId,
    year,
    search,
    page,
    limit,
  });

  const totalPages = Math.ceil(totalItems / limit) || 1;

  return {
    items,
    pagination: {
      page,
      limit,
      total_items: totalItems,
      total_pages: totalPages,
    },
  };
}

/**
 * Uploads a new document with metadata and tags.
 *
 * @param {object} params
 * @param {object} params.user Current user from req.user { user_id, role_id }
 * @param {object} params.file Multer file object
 * @param {object} params.body Request body
 * @returns {Promise<object>}
 */
async function uploadDocument({ user, file, body }) {
  if (!file) {
    throw new AppError('VALIDATION_ERROR', 400, 'Berkas dokumen wajib diunggah.', [
      { field: 'file', message: 'Berkas dokumen wajib diunggah.' },
    ]);
  }

  const cleanupFile = async () => {
    await safeUnlink(file.path);
  };

  try {
    // 0. Determine and validate module
    const targetModule = body.module ? String(body.module).trim() : 'program';
    if (!ALLOWED_MODULES.includes(targetModule)) {
      throw new AppError('VALIDATION_ERROR', 400, 'Modul dokumen tidak valid.', [
        { field: 'module', message: 'Modul dokumen tidak valid.' },
      ]);
    }

    // 1. Basic validation of required fields
    const title = body.title ? String(body.title).trim() : '';
    if (!title || title.length < 3 || title.length > 255) {
      throw new AppError('VALIDATION_ERROR', 400, 'Judul dokumen harus antara 3 dan 255 karakter.', [
        { field: 'title', message: 'Judul dokumen harus antara 3 dan 255 karakter.' },
      ]);
    }

    const sectionId = parseInt(body.section_id, 10);
    if (!Number.isInteger(sectionId) || sectionId <= 0) {
      throw new AppError('VALIDATION_ERROR', 400, 'Section dokumen wajib dipilih.', [
        { field: 'section_id', message: 'Section dokumen wajib dipilih.' },
      ]);
    }

    const categoryId = parseInt(body.category_id, 10);
    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      throw new AppError('VALIDATION_ERROR', 400, 'Kategori dokumen wajib dipilih.', [
        { field: 'category_id', message: 'Kategori dokumen wajib dipilih.' },
      ]);
    }

    const year = parseInt(body.year, 10);
    if (!Number.isInteger(year) || year < 1901 || year > 2155) {
      throw new AppError('VALIDATION_ERROR', 400, 'Tahun terbit tidak valid (1901–2155).', [
        { field: 'year', message: 'Tahun terbit tidak valid (1901–2155).' },
      ]);
    }

    const description = body.description ? String(body.description).trim() : null;
    if (description && description.length > 2000) {
      throw new AppError('VALIDATION_ERROR', 400, 'Deskripsi maksimal 2000 karakter.', [
        { field: 'description', message: 'Deskripsi maksimal 2000 karakter.' },
      ]);
    }

    let referencesLink = body.references_link ? String(body.references_link).trim() : null;
    if (referencesLink) {
      if (referencesLink.length > 255) {
        throw new AppError('VALIDATION_ERROR', 400, 'Tautan referensi maksimal 255 karakter.', [
          { field: 'references_link', message: 'Tautan referensi maksimal 255 karakter.' },
        ]);
      }
      try {
        new URL(referencesLink);
      } catch {
        throw new AppError('VALIDATION_ERROR', 400, 'Format tautan referensi tidak valid.', [
          { field: 'references_link', message: 'Format tautan referensi tidak valid.' },
        ]);
      }
    }

    // Parse tag_ids (can be JSON string, single number, or array)
    let tagIds = [];
    if (body.tag_ids) {
      if (Array.isArray(body.tag_ids)) {
        tagIds = body.tag_ids.map((id) => parseInt(id, 10)).filter(Number.isInteger);
      } else if (typeof body.tag_ids === 'string') {
        try {
          const parsed = JSON.parse(body.tag_ids);
          if (Array.isArray(parsed)) {
            tagIds = parsed.map((id) => parseInt(id, 10)).filter(Number.isInteger);
          } else if (Number.isInteger(parseInt(body.tag_ids, 10))) {
            tagIds = [parseInt(body.tag_ids, 10)];
          }
        } catch {
          if (Number.isInteger(parseInt(body.tag_ids, 10))) {
            tagIds = [parseInt(body.tag_ids, 10)];
          }
        }
      }
    }
    // Remove duplicates
    tagIds = [...new Set(tagIds)];

    // 2. Validate section exists and belongs to the requested module
    const sectionRecord = await sectionRepository.findById(sectionId);
    if (!sectionRecord) {
      throw new AppError('VALIDATION_ERROR', 400, 'Section tidak ditemukan di sistem.', [
        { field: 'section_id', message: 'Section tidak ditemukan di sistem.' },
      ]);
    }
    if (sectionRecord.module !== targetModule) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        `Section '${sectionRecord.section_name}' tidak termasuk dalam modul ${targetModule}.`,
        [
          { field: 'section_id', message: `Section tidak sesuai dengan modul ${targetModule}.` },
        ]
      );
    }

    // 3. Validate category exists
    const categoryRecord = await categoryRepository.findById(categoryId);
    if (!categoryRecord) {
      throw new AppError('VALIDATION_ERROR', 400, 'Kategori dokumen tidak valid.', [
        { field: 'category_id', message: 'Kategori dokumen tidak valid.' },
      ]);
    }

    // 4. Validate tag_ids: all specified tag IDs must exist in database
    if (tagIds.length > 0) {
      const existingTags = await tagRepository.findByIds(tagIds);
      const existingTagIds = new Set(existingTags.map((t) => t.tag_id));
      const invalidTagId = tagIds.find((id) => !existingTagIds.has(id));
      if (invalidTagId !== undefined) {
        throw new AppError('VALIDATION_ERROR', 400, `Tag dengan ID ${invalidTagId} tidak ditemukan di sistem.`, [
          { field: 'tag_ids', message: `Tag dengan ID ${invalidTagId} tidak ditemukan di sistem.` },
        ]);
      }
    }

    // 5. Staff division authorization enforcement (AC-2.10, AC-4.03)
    if (user.role_id === ROLE_ID.STAFF) {
      const userRecord = await userRepository.findById(user.user_id);
      if (!userRecord || !userRecord.division_id) {
        throw new AppError(
          'FORBIDDEN',
          403,
          'Divisi Anda tidak memiliki kewenangan mengunggah dokumen.'
        );
      }

      const divisionId = userRecord.division_id;
      const allowedSections =
        DIVISION_SECTION_PERMISSIONS[divisionId] ||
        (userRecord.section_id ? [userRecord.section_id] : []);

      if (!allowedSections.includes(Number(sectionId))) {
        throw new AppError(
          'FORBIDDEN',
          403,
          'Anda tidak memiliki kewenangan mengunggah dokumen pada seksi ini.'
        );
      }
    }

    // 6. Determine initial index_status (AC-2.7, AC-2.8)
    const ext = path.extname(file.originalname).toLowerCase();
    let initialIndexStatus = 'pending';
    if (['.xlsx', '.pptx'].includes(ext)) {
      initialIndexStatus = 'no_text';
    }

    // 7. Sanitize file name and build relative storage path
    const sanitizedOriginalName = path
      .basename(file.originalname)
      .replace(/[\/\\]/g, '')
      .substring(0, 255);

    const yearFolder = new Date().getUTCFullYear().toString();
    const relativeFilePath = `documents/${yearFolder}/${file.filename}`;

    // 8. Execute Database Transaction
    const conn = await pool.getConnection();
    let documentId;

    try {
      await conn.beginTransaction();

      documentId = await documentRepository.create(
        {
          userId: user.user_id,
          sectionId,
          categoryId,
          title,
          description,
          filePath: relativeFilePath,
          fileName: sanitizedOriginalName,
          fileType: file.mimetype,
          fileSize: file.size,
          indexStatus: initialIndexStatus,
          module: targetModule,
          year,
          referencesLink,
        },
        conn
      );

      if (tagIds.length > 0) {
        await documentRepository.setTags(documentId, tagIds, conn);
      }

      await conn.commit();
    } catch (dbErr) {
      await conn.rollback();
      // On DB failure, remove physical file from disk to prevent orphan file (AC-2.9)
      await cleanupFile();
      throw dbErr;
    } finally {
      conn.release();
    }

    // Trigger async indexing if file is eligible (pending)
    if (initialIndexStatus === 'pending') {
      searchService.indexDocument(documentId).catch((err) => {
        console.warn(`[SEARCH_SERVICE_TRIGGER] Document ${documentId}:`, err.message);
      });
    }

    return {
      document_id: documentId,
      title,
      file_name: sanitizedOriginalName,
      file_size: file.size,
      index_status: initialIndexStatus,
      created_at: new Date().toISOString(),
    };
  } catch (err) {
    // If validation error occurred before transaction, clean up physical file
    await cleanupFile();
    throw err;
  }
}

/**
 * Retrieves a single document by ID.
 *
 * @param {number} documentId
 * @returns {Promise<object>}
 */
async function getDocumentById(documentId) {
  const doc = await documentRepository.findById(documentId);
  if (!doc || !ALLOWED_MODULES.includes(doc.module)) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  // Remove internal file_path from public view response
  const { file_path, ...publicData } = doc;
  return publicData;
}

/**
 * Prepares file download for an authenticated user.
 *
 * @param {number} documentId
 * @returns {Promise<{ absolutePath: string, fileName: string, fileType: string, fileSize: number }>}
 */
async function getDocumentForDownload(documentId) {
  const doc = await documentRepository.findById(documentId);
  if (!doc || !ALLOWED_MODULES.includes(doc.module)) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  const uploadRoot = path.resolve(env.upload.dir);
  const absolutePath = path.resolve(uploadRoot, doc.file_path);

  // Security check: ensure path does not traverse outside uploadRoot
  if (!absolutePath.startsWith(uploadRoot)) {
    throw new AppError('FORBIDDEN', 403, 'Akses berkas tidak valid.');
  }

  // Check physical file existence (AC-2.11)
  try {
    await fs.promises.access(absolutePath, fs.constants.R_OK);
  } catch {
    throw new AppError('NOT_FOUND', 404, 'Berkas fisik tidak ditemukan di server.');
  }

  return {
    absolutePath,
    fileName: doc.file_name,
    fileType: doc.file_type,
    fileSize: doc.file_size,
  };
}

/**
 * Updates document metadata with ownership and division authorization.
 *
 * @param {object} params
 * @param {number} params.documentId
 * @param {object} params.user Current user { user_id, role_id }
 * @param {object} params.body Update fields
 * @returns {Promise<object>}
 */
async function updateDocument({ documentId, user, body }) {
  const doc = await documentRepository.findById(documentId);
  if (!doc || !ALLOWED_MODULES.includes(doc.module)) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  // Authorization check (AC-2.12, AC-4.12)
  if (user.role_id === ROLE_ID.STAFF) {
    if (doc.uploader.user_id !== user.user_id) {
      throw new AppError('FORBIDDEN', 403, 'Anda hanya dapat mengedit dokumen milik Anda sendiri.');
    }

    const userRecord = await userRepository.findById(user.user_id);
    const divisionId = userRecord?.division_id;
    const allowedSections =
      (divisionId ? DIVISION_SECTION_PERMISSIONS[divisionId] : null) ||
      (userRecord?.section_id ? [userRecord.section_id] : []);

    if (!allowedSections.includes(Number(doc.section.section_id))) {
      throw new AppError(
        'FORBIDDEN',
        403,
        'Anda tidak memiliki kewenangan mengedit dokumen di luar seksi divisi Anda.'
      );
    }
  }

  const updateData = {};

  if (body.title !== undefined) {
    const title = String(body.title).trim();
    if (title.length < 3 || title.length > 255) {
      throw new AppError('VALIDATION_ERROR', 400, 'Judul dokumen harus antara 3 dan 255 karakter.', [
        { field: 'title', message: 'Judul dokumen harus antara 3 dan 255 karakter.' },
      ]);
    }
    updateData.title = title;
  }

  if (body.description !== undefined) {
    const description = body.description ? String(body.description).trim() : null;
    if (description && description.length > 2000) {
      throw new AppError('VALIDATION_ERROR', 400, 'Deskripsi maksimal 2000 karakter.', [
        { field: 'description', message: 'Deskripsi maksimal 2000 karakter.' },
      ]);
    }
    updateData.description = description;
  }

  if (body.category_id !== undefined) {
    const categoryId = parseInt(body.category_id, 10);
    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      throw new AppError('VALIDATION_ERROR', 400, 'Kategori dokumen tidak valid.', [
        { field: 'category_id', message: 'Kategori dokumen tidak valid.' },
      ]);
    }
    const cat = await categoryRepository.findById(categoryId);
    if (!cat) {
      throw new AppError('VALIDATION_ERROR', 400, 'Kategori dokumen tidak ditemukan.', [
        { field: 'category_id', message: 'Kategori dokumen tidak ditemukan.' },
      ]);
    }
    updateData.categoryId = categoryId;
  }

  if (body.year !== undefined) {
    const year = parseInt(body.year, 10);
    if (!Number.isInteger(year) || year < 1901 || year > 2155) {
      throw new AppError('VALIDATION_ERROR', 400, 'Tahun terbit tidak valid (1901–2155).', [
        { field: 'year', message: 'Tahun terbit tidak valid (1901–2155).' },
      ]);
    }
    updateData.year = year;
  }

  if (body.references_link !== undefined) {
    const referencesLink = body.references_link ? String(body.references_link).trim() : null;
    if (referencesLink) {
      if (referencesLink.length > 255) {
        throw new AppError('VALIDATION_ERROR', 400, 'Tautan referensi maksimal 255 karakter.', [
          { field: 'references_link', message: 'Tautan referensi maksimal 255 karakter.' },
        ]);
      }
      try {
        new URL(referencesLink);
      } catch {
        throw new AppError('VALIDATION_ERROR', 400, 'Format tautan referensi tidak valid.', [
          { field: 'references_link', message: 'Format tautan referensi tidak valid.' },
        ]);
      }
    }
    updateData.referencesLink = referencesLink;
  }

  // Parse and validate tag_ids if provided
  let newTagIds;
  if (body.tag_ids !== undefined) {
    let rawTags = body.tag_ids;
    if (typeof rawTags === 'string') {
      try {
        rawTags = JSON.parse(rawTags);
      } catch {
        rawTags = [rawTags];
      }
    }
    if (Array.isArray(rawTags)) {
      newTagIds = rawTags.map((id) => parseInt(id, 10)).filter(Number.isInteger);
    } else {
      newTagIds = [];
    }
    newTagIds = [...new Set(newTagIds)];

    if (newTagIds.length > 0) {
      const existingTags = await tagRepository.findByIds(newTagIds);
      const existingIds = new Set(existingTags.map((t) => t.tag_id));
      const invalidId = newTagIds.find((id) => !existingIds.has(id));
      if (invalidId !== undefined) {
        throw new AppError('VALIDATION_ERROR', 400, `Tag dengan ID ${invalidId} tidak ditemukan di sistem.`, [
          { field: 'tag_ids', message: `Tag dengan ID ${invalidId} tidak ditemukan di sistem.` },
        ]);
      }
    }
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    if (Object.keys(updateData).length > 0) {
      await documentRepository.update(documentId, updateData, conn);
    }

    if (newTagIds !== undefined) {
      await documentRepository.setTags(documentId, newTagIds, conn);
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  // If document is indexed or pending, re-sync index with updated metadata
  if (doc.index_status !== 'no_text') {
    searchService.indexDocument(documentId).catch((err) => {
      console.warn(`[SEARCH_SERVICE_TRIGGER] Reindex document ${documentId}:`, err.message);
    });
  }

  return {
    document_id: documentId,
    updated: true,
    message: 'Metadata dokumen berhasil diperbarui.',
  };
}

/**
 * Deletes a document and its physical file. (Admin only)
 *
 * @param {object} params
 * @param {number} params.documentId
 * @param {object} params.user Current user
 * @returns {Promise<object>}
 */
async function deleteDocument({ documentId, user }) {
  if (user.role_id !== ROLE_ID.ADMIN) {
    throw new AppError('FORBIDDEN', 403, 'Hanya Admin yang berwenang menghapus dokumen.');
  }

  const doc = await documentRepository.findById(documentId);
  if (!doc || !ALLOWED_MODULES.includes(doc.module)) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Remove tags junction entries
    await documentRepository.setTags(documentId, [], conn);
    // Remove document record
    await documentRepository.deleteById(documentId, conn);

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  // After DB is committed, clean up physical file from disk (AC-2.14)
  const uploadRoot = path.resolve(env.upload.dir);
  const absolutePath = path.resolve(uploadRoot, doc.file_path);
  await safeUnlink(absolutePath);

  // Synchronize index removal with search service
  searchService.deleteDocumentIndex(documentId).catch((err) => {
    console.warn(`[SEARCH_SERVICE_TRIGGER] Delete index document ${documentId}:`, err.message);
  });

  return {
    document_id: documentId,
    message: 'Dokumen berhasil dihapus.',
  };
}

/**
 * Re-indexes a document on-demand through search service.
 *
 * @param {object} params
 * @param {number} params.documentId
 * @param {object} params.user Current user
 * @returns {Promise<object>}
 */
async function reindexDocument({ documentId, user }) {
  const doc = await documentRepository.findById(documentId);
  if (!doc || !ALLOWED_MODULES.includes(doc.module)) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  if (user.role_id === ROLE_ID.STAFF) {
    if (doc.uploader.user_id !== user.user_id) {
      throw new AppError('FORBIDDEN', 403, 'Anda hanya dapat mengindeks ulang dokumen milik Anda sendiri.');
    }
    const userRecord = await userRepository.findById(user.user_id);
    const divisionId = userRecord?.division_id;
    const allowedSections =
      (divisionId ? DIVISION_SECTION_PERMISSIONS[divisionId] : null) ||
      (userRecord?.section_id ? [userRecord.section_id] : []);

    if (!allowedSections.includes(Number(doc.section.section_id))) {
      throw new AppError(
        'FORBIDDEN',
        403,
        'Anda tidak memiliki kewenangan mengindeks dokumen di luar seksi divisi Anda.'
      );
    }
  }

  const indexResult = await searchService.indexDocument(documentId);
  const updatedDoc = await documentRepository.findById(documentId);

  return {
    document_id: documentId,
    index_status: updatedDoc ? updatedDoc.index_status : 'unknown',
    result: indexResult,
  };
}

/**
 * Dedicated hybrid content and metadata search.
 *
 * @param {object} params
 * @returns {Promise<object>}
 */
async function searchDocuments(params) {
  const query = params.q || params.query || params.search;
  if (!query || String(query).trim() === '') {
    return {
      items: [],
      pagination: {
        page: 1,
        limit: 10,
        total_items: 0,
        total_pages: 1,
      },
    };
  }

  let moduleName = undefined;
  if (params.module && String(params.module).trim() !== '') {
    const rawModule = String(params.module).trim();
    if (!ALLOWED_MODULES.includes(rawModule) && rawModule !== 'all') {
      throw new AppError('VALIDATION_ERROR', 400, 'Modul dokumen tidak valid.', [
        { field: 'module', message: 'Modul dokumen tidak valid.' },
      ]);
    }
    if (rawModule !== 'all') {
      moduleName = rawModule;
    }
  }

  const page = Math.max(1, parseInt(params.page, 10) || 1);
  const rawLimit = parseInt(params.limit, 10) || 10;
  const limit = Math.min(Math.max(1, rawLimit), MAX_PAGINATION_LIMIT);

  const sectionId = params.section_id !== undefined && params.section_id !== ''
    ? parseInt(params.section_id, 10)
    : undefined;
  const categoryId = params.category_id !== undefined && params.category_id !== ''
    ? parseInt(params.category_id, 10)
    : undefined;
  const year = params.year !== undefined && params.year !== ''
    ? parseInt(params.year, 10)
    : undefined;

  const result = await searchService.searchDocuments({
    query: String(query).trim(),
    module: moduleName,
    sectionId,
    categoryId,
    year,
    page,
    limit,
  });

  if (result && Array.isArray(result.items)) {
    return result;
  }

  // Graceful fallback to SQL metadata search if search service is unreachable.
  // When moduleName is undefined (global search), pass null so findAll searches across all modules.
  const repoModule = moduleName !== undefined ? moduleName : null;
  const { items, totalItems } = await documentRepository.findAll({
    module: repoModule,
    sectionId,
    categoryId,
    year,
    search: String(query).trim(),
    page,
    limit,
  });

  const totalPages = Math.ceil(totalItems / limit) || 1;

  return {
    items,
    pagination: {
      page,
      limit,
      total_items: totalItems,
      total_pages: totalPages,
    },
  };
}

/**
 * Triggers a controlled, full-corpus reindex (Decision 2). Admin only.
 *
 * @param {object} params
 * @param {object} params.user Current user
 * @param {string} [params.module] Target module
 * @returns {Promise<object>}
 */
async function reindexCorpus({ user, module: moduleName }) {
  if (user.role_id !== ROLE_ID.ADMIN) {
    throw new AppError('FORBIDDEN', 403, 'Hanya Admin yang berwenang melakukan re-index massal korpus.');
  }

  return searchService.reindexCorpus({ module: moduleName });
}

module.exports = {
  getDocuments,
  searchDocuments,
  reindexCorpus,
  uploadDocument,
  getDocumentById,
  getDocumentForDownload,
  updateDocument,
  deleteDocument,
  reindexDocument,
};
