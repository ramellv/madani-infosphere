'use strict';

/**
 * services/document.service.js
 * Business logic for document management (Module 2).
 *
 * Rules:
 * - Allowed formats: PDF, DOCX, CSV, XLSX, PPTX
 * - Size limit: env.upload.maxMb (default 25 MB)
 * - Initial index_status: 'pending' (PDF/DOCX/CSV) or 'no_text' (XLSX/PPTX)
 * - Staff can only upload to their division's allowed section(s)
 * - Read-only Staff divisions (e.g. Direksi, division_id = 10) cannot upload or request description suggestions
 * - Staff can only edit or reindex their own documents in their division's allowed section(s)
 * - Admin and Super Admin can upload/edit/reindex/delete across all modules and sections
 * - Unknown roles are always rejected fail-closed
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
const activityLogService = require('./activity-log.service');
const { AppError } = require('../middleware/errorHandler');
const {
  ROLE_ID,
  isKnownRoleId,
  isAdminEquivalentRole,
} = require('../constants/roles');
const {
  ALLOWED_MODULES,
  getAllowedSectionsForStaff,
} = require('../constants/permissions');

const MAX_PAGINATION_LIMIT = 50;

/**
 * Validates that `user` carries an authenticated integer role_id within the explicit
 * 3-role allowlist (Staff, Admin, Super Admin). Fails closed on missing or unknown roles.
 *
 * @param {object} user
 */
function assertValidAuthenticatedRole(user) {
  if (!user) {
    throw new AppError('UNAUTHENTICATED', 401, 'Autentikasi diperlukan.');
  }

  const roleId = Number.isInteger(user.role_id)
    ? user.role_id
    : (user.role && Number.isInteger(user.role.role_id) ? user.role.role_id : null);

  if (!Number.isInteger(roleId)) {
    throw new AppError('UNAUTHENTICATED', 401, 'Autentikasi diperlukan.');
  }

  if (!isKnownRoleId(roleId)) {
    throw new AppError('FORBIDDEN', 403, 'Anda tidak memiliki akses ke fitur ini.');
  }

  if (user.role_id === undefined) {
    user.role_id = roleId;
  }
  if (user.division_id === undefined && user.division && Number.isInteger(user.division.division_id)) {
    user.division_id = user.division.division_id;
  }
}

/**
 * Resolves live division_id and allowed upload/edit section IDs for a Staff user.
 *
 * @param {object} user
 * @returns {Promise<{ divisionId: number|null, allowedSections: Array<number> }>}
 */
async function resolveStaffAllowedSections(user) {
  if (!user || !Number.isInteger(user.user_id) || user.user_id <= 0) {
    return { divisionId: null, allowedSections: [] };
  }

  const userRecord = await userRepository.findById(user.user_id);
  const rawDivisionId = userRecord ? Number(userRecord.division_id) : NaN;
  if (!userRecord || !Number.isInteger(rawDivisionId) || rawDivisionId <= 0) {
    return { divisionId: null, allowedSections: [] };
  }

  const fallbackSectionId =
    userRecord.section_id !== null && userRecord.section_id !== undefined
      ? Number(userRecord.section_id)
      : null;

  const allowedSections = getAllowedSectionsForStaff({
    divisionId: rawDivisionId,
    fallbackSectionId,
  });

  return {
    divisionId: rawDivisionId,
    allowedSections,
  };
}

/**
 * Verifies that the authenticated user is allowed to upload documents (and use upload helpers
 * such as extractive description suggestion) BEFORE any file is buffered, processed, or written.
 * - Admin & Super Admin: allowed across all modules.
 * - Staff: allowed ONLY if their division has at least one upload section (rejects Direksi division_id = 10).
 * - Unknown roles: rejected 403 FORBIDDEN.
 *
 * @param {object} user
 * @returns {Promise<{ isStaff: boolean, divisionId: number|null, allowedSections: Array<number>|null }>}
 */
async function assertDocumentUploadCapability(user) {
  assertValidAuthenticatedRole(user);

  if (isAdminEquivalentRole(user.role_id)) {
    return {
      isStaff: false,
      divisionId: Number.isInteger(user.division_id) ? user.division_id : null,
      allowedSections: null,
    };
  }

  if (user.role_id === ROLE_ID.STAFF) {
    const { divisionId, allowedSections } = await resolveStaffAllowedSections(user);
    if (!divisionId || allowedSections.length === 0) {
      throw new AppError(
        'FORBIDDEN',
        403,
        'Divisi Anda tidak memiliki kewenangan mengunggah dokumen.'
      );
    }

    return {
      isStaff: true,
      divisionId,
      allowedSections,
    };
  }

  throw new AppError('FORBIDDEN', 403, 'Anda tidak memiliki akses ke fitur ini.');
}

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
 * Unlinks a file given its relative path (e.g. documents/2026/uuid.pdf).
 * Ensures path traversal safety by asserting that resolved path starts with uploadRoot.
 *
 * @param {string} relativeFilePath
 */
async function safeUnlinkRelativeFile(relativeFilePath) {
  if (!relativeFilePath || typeof relativeFilePath !== 'string') return;
  const uploadRoot = path.resolve(env.upload.dir);
  const absolutePath = path.resolve(uploadRoot, relativeFilePath);
  if (!absolutePath.startsWith(uploadRoot)) {
    console.warn(`[PATH_TRAVERSAL_PREVENTED] Path traversal attempt in safeUnlinkRelativeFile: ${relativeFilePath}`);
    return;
  }
  await safeUnlink(absolutePath);
}

/**
 * Defensive filter for hybrid search service results:
 * Excludes items with non-finite, zero, or negative similarity_score while preserving
 * positive scores (even very small ones) without destructive rounding.
 *
 * @param {object} searchResult
 * @param {number} page
 * @param {number} limit
 * @returns {object}
 */
function sanitizeSearchServiceResult(searchResult, page, limit) {
  const rawItems = Array.isArray(searchResult.items) ? searchResult.items : [];
  const validItems = [];

  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const numScore = Number(item.similarity_score);
    if (!Number.isFinite(numScore) || numScore <= 0) {
      continue;
    }
    validItems.push({
      ...item,
      similarity_score: numScore,
    });
  }

  const removedCount = rawItems.length - validItems.length;
  if (removedCount === 0) {
    return {
      ...searchResult,
      items: validItems,
    };
  }

  const rawPagination = searchResult.pagination || {};
  const rawTotal = Number(rawPagination.total_items ?? rawPagination.total ?? rawItems.length);
  const adjustedTotal = Math.max(
    validItems.length,
    Number.isFinite(rawTotal) ? Math.max(0, rawTotal - removedCount) : validItems.length
  );
  const safeLimit = Number(rawPagination.limit) || limit || 10;
  const adjustedTotalPages = adjustedTotal > 0 ? Math.ceil(adjustedTotal / safeLimit) : 1;

  return {
    ...searchResult,
    items: validItems,
    pagination: {
      ...rawPagination,
      page: Number(rawPagination.page) || page || 1,
      limit: safeLimit,
      total: adjustedTotal,
      total_items: adjustedTotal,
      total_pages: adjustedTotalPages,
    },
  };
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
      return sanitizeSearchServiceResult(searchResult, page, limit);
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
 * Validates Google Drive URL (Docs, Sheets, Slides).
 * Must be HTTPS and from exact domain docs.google.com or drive.google.com.
 *
 * @param {string} rawUrl
 * @returns {string} Trimmed valid URL
 */
function validateGoogleDriveUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new AppError('VALIDATION_ERROR', 400, 'Tautan Google Drive wajib diisi.', [
      { field: 'external_url', message: 'Tautan Google Drive wajib diisi.' },
    ]);
  }

  const trimmed = rawUrl.trim();
  if (trimmed.length > 1000) {
    throw new AppError('VALIDATION_ERROR', 400, 'Tautan Google Drive maksimal 1000 karakter.', [
      { field: 'external_url', message: 'Tautan Google Drive maksimal 1000 karakter.' },
    ]);
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AppError('VALIDATION_ERROR', 400, 'Format URL Google Drive tidak valid.', [
      { field: 'external_url', message: 'Format URL Google Drive tidak valid.' },
    ]);
  }

  if (parsed.protocol !== 'https:') {
    throw new AppError('VALIDATION_ERROR', 400, 'Tautan Google Drive harus menggunakan protokol aman HTTPS.', [
      { field: 'external_url', message: 'Protokol tautan harus HTTPS (https://).' },
    ]);
  }

  const hostname = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  // Strict hostname checking to prevent domain spoofing (e.g. docs.google.com.attacker.com)
  if (hostname !== 'docs.google.com' && hostname !== 'drive.google.com') {
    throw new AppError('VALIDATION_ERROR', 400, 'Domain tautan harus docs.google.com atau drive.google.com.', [
      { field: 'external_url', message: 'Tautan harus berasal dari domain resmi docs.google.com atau drive.google.com.' },
    ]);
  }

  // Path validation for docs, spreadsheets, presentation, or drive file
  const isGoogleDocs = hostname === 'docs.google.com' && /^\/document\/d\/[a-zA-Z0-9_-]+/i.test(pathname);
  const isGoogleSheets = hostname === 'docs.google.com' && /^\/spreadsheets\/d\/[a-zA-Z0-9_-]+/i.test(pathname);
  const isGoogleSlides = hostname === 'docs.google.com' && /^\/presentation\/d\/[a-zA-Z0-9_-]+/i.test(pathname);
  const isDriveFile = hostname === 'drive.google.com' && (
    /^\/file\/d\/[a-zA-Z0-9_-]+/i.test(pathname) ||
    (pathname === '/open' && parsed.searchParams.has('id'))
  );

  if (!isGoogleDocs && !isGoogleSheets && !isGoogleSlides && !isDriveFile) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Tautan Google Drive harus merujuk ke berkas Google Docs, Google Sheets, atau Google Slides yang valid.',
      [
        {
          field: 'external_url',
          message: 'Tautan harus berupa dokumen Google Docs (/document/d/...), Sheets (/spreadsheets/d/...), Slides (/presentation/d/...), atau Drive File (/file/d/...).',
        },
      ]
    );
  }

  // URL Normalization & Sanitization:
  // - Retain standard HTTPS and valid domain (docs.google.com or drive.google.com)
  // - Retain document path and ID
  // - Retain only essential parameters (e.g. ?id=... on /open, ?gid=... for Sheets)
  // - Strip unnecessary authentication tokens, tracking codes, or session parameters (usp, authuser, token, etc.)
  const cleanUrl = new URL(`https://${hostname}${pathname}`);

  if (pathname === '/open' && parsed.searchParams.has('id')) {
    const docId = parsed.searchParams.get('id');
    if (docId) {
      cleanUrl.searchParams.set('id', docId.trim());
    }
  } else if (isGoogleSheets && parsed.searchParams.has('gid')) {
    const gid = parsed.searchParams.get('gid');
    if (gid) {
      cleanUrl.searchParams.set('gid', gid.trim());
    }
  }

  // Preserve anchor hash if present and safe (e.g. #heading=... or #gid=...)
  if (parsed.hash && /^[#a-zA-Z0-9_.=-]+$/.test(parsed.hash)) {
    cleanUrl.hash = parsed.hash;
  }

  return cleanUrl.toString();
}

/**
 * Uploads a new document with metadata and tags.
 *
 * @param {object} params
 * @param {object} params.user Current user from req.user { user_id, role_id }
 * @param {object} params.file Multer file object
 * @param {object} params.body Request body
 * @param {object} [params.requestContext] Request network context { ip, userAgent }
 * @returns {Promise<object>}
 */
async function uploadDocument({ user, file, body, requestContext = {} }) {
  const cleanupFile = async () => {
    if (file && file.path) {
      await safeUnlink(file.path);
    }
  };

  try {
    // 0a. Explicit role allowlist & Staff division upload capability check (fail-closed)
    const uploadCapability = await assertDocumentUploadCapability(user);

    // 0b. Validate source_type ('file' or 'google_drive')
    const rawSourceType = body.source_type ? String(body.source_type).trim().toLowerCase() : 'file';
    if (!['file', 'google_drive'].includes(rawSourceType)) {
      throw new AppError('VALIDATION_ERROR', 400, 'Tipe sumber dokumen tidak valid.', [
        { field: 'source_type', message: "Tipe sumber dokumen harus 'file' atau 'google_drive'." },
      ]);
    }
    const sourceType = rawSourceType;

    let externalUrl = null;
    if (sourceType === 'file') {
      if (!file) {
        throw new AppError('VALIDATION_ERROR', 400, 'Berkas dokumen wajib diunggah.', [
          { field: 'file', message: 'Berkas dokumen wajib diunggah.' },
        ]);
      }
    } else {
      // sourceType === 'google_drive'
      externalUrl = validateGoogleDriveUrl(body.external_url);
    }

    // 0c. Determine and validate module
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

    // 5. Explicit role allowlist & Staff division-section authorization enforcement (AC-2.10, AC-4.03)
    if (user.role_id === ROLE_ID.STAFF) {
      if (
        !uploadCapability.allowedSections ||
        !uploadCapability.allowedSections.includes(Number(sectionId))
      ) {
        throw new AppError(
          'FORBIDDEN',
          403,
          'Anda tidak memiliki kewenangan mengunggah dokumen pada seksi ini.'
        );
      }
    } else if (!isAdminEquivalentRole(user.role_id)) {
      throw new AppError('FORBIDDEN', 403, 'Anda tidak memiliki akses ke fitur ini.');
    }

    // 6. Determine initial index_status & file attributes
    let initialIndexStatus = 'pending';
    let relativeFilePath = null;
    let sanitizedOriginalName = null;
    let fileMimeType = null;
    let fileSize = null;

    if (sourceType === 'file') {
      const ext = path.extname(file.originalname).toLowerCase();
      if (['.xlsx', '.pptx'].includes(ext)) {
        initialIndexStatus = 'no_text';
      }

      sanitizedOriginalName = path
        .basename(file.originalname)
        .replace(/[\/\\]/g, '')
        .substring(0, 255);

      const yearFolder = new Date().getUTCFullYear().toString();
      relativeFilePath = `documents/${yearFolder}/${file.filename}`;
      fileMimeType = file.mimetype;
      fileSize = file.size;
    } else {
      // sourceType === 'google_drive'
      initialIndexStatus = 'no_text';
      // For google_drive: file_path, file_name, file_type, file_size remain null
    }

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
          sourceType,
          externalUrl,
          filePath: relativeFilePath,
          fileName: sanitizedOriginalName,
          fileType: fileMimeType,
          fileSize,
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

      await activityLogService.logActivity(
        {
          action: 'DOCUMENT_UPLOADED',
          entityType: 'document',
          entityId: documentId,
          description: `Mengunggah dokumen '${title}'`,
          actor: user,
          metadata: {
            title,
            module: targetModule,
            source_type: sourceType,
            external_url: externalUrl || undefined,
            section_id: sectionId,
            section_name: sectionRecord.section_name,
            category_id: categoryId,
            category_name: categoryRecord.category_name,
            file_name: sanitizedOriginalName || undefined,
            file_size: fileSize !== null && fileSize !== undefined ? fileSize : undefined,
            tags: tagIds.length > 0 ? tagIds : undefined,
          },
          requestContext,
        },
        conn
      );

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
      source_type: sourceType,
      external_url: externalUrl || null,
      file_name: sanitizedOriginalName,
      file_size: fileSize,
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
  if (!doc || !ALLOWED_MODULES.includes(doc.module) || doc.deleted_at !== null) {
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
  if (!doc || !ALLOWED_MODULES.includes(doc.module) || doc.deleted_at !== null) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  // Handle Google Drive document (external source)
  if (doc.source_type === 'google_drive') {
    return {
      isExternal: true,
      externalUrl: doc.external_url,
      sourceType: 'google_drive',
      title: doc.title,
      module: doc.module,
    };
  }

  const uploadRoot = path.resolve(env.upload.dir);
  const absolutePath = path.resolve(uploadRoot, doc.file_path);
  const relativePath = path.relative(uploadRoot, absolutePath);

  // Security check: ensure path does not traverse outside uploadRoot
  if (
    !relativePath ||
    relativePath === '..' ||
    relativePath.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativePath)
  ) {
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
    title: doc.title,
    module: doc.module,
  };
}

/**
 * Converts a validated Google Drive / Docs / Sheets / Slides URL to an embeddable preview URL.
 *
 * @param {string} rawUrl Validated HTTPS Google Drive / Docs URL
 * @returns {string} Embeddable preview URL
 */
function toGoogleDrivePreviewUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return rawUrl;
  }
  try {
    const parsed = new URL(rawUrl);
    const hostname = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname;

    // 1. Google Drive /open?id=<fileId>
    if (hostname === 'drive.google.com' && pathname === '/open' && parsed.searchParams.has('id')) {
      const fileId = parsed.searchParams.get('id');
      return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
    }

    // 2. Google Drive /file/d/<fileId>
    const driveFileMatch = pathname.match(/^\/file\/d\/([a-zA-Z0-9_-]+)/i);
    if (hostname === 'drive.google.com' && driveFileMatch) {
      return `https://drive.google.com/file/d/${driveFileMatch[1]}/preview`;
    }

    // 3. Google Docs /document/d/<docId>
    const docMatch = pathname.match(/^\/document\/d\/([a-zA-Z0-9_-]+)/i);
    if (hostname === 'docs.google.com' && docMatch) {
      return `https://docs.google.com/document/d/${docMatch[1]}/preview`;
    }

    // 4. Google Sheets /spreadsheets/d/<sheetId>
    const sheetMatch = pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i);
    if (hostname === 'docs.google.com' && sheetMatch) {
      const preview = new URL(`https://docs.google.com/spreadsheets/d/${sheetMatch[1]}/preview`);
      if (parsed.searchParams.has('gid')) {
        preview.searchParams.set('gid', parsed.searchParams.get('gid'));
      }
      return preview.toString();
    }

    // 5. Google Slides /presentation/d/<slideId>
    const slidesMatch = pathname.match(/^\/presentation\/d\/([a-zA-Z0-9_-]+)/i);
    if (hostname === 'docs.google.com' && slidesMatch) {
      return `https://docs.google.com/presentation/d/${slidesMatch[1]}/preview`;
    }

    return rawUrl;
  } catch {
    return rawUrl;
  }
}

/**
 * Prepares document file or external source preview for an authenticated user.
 *
 * @param {number} documentId
 * @returns {Promise<object>}
 */
async function getDocumentForPreview(documentId) {
  if (!documentId || !Number.isInteger(documentId) || documentId <= 0) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  const doc = await documentRepository.findById(documentId);
  if (!doc || !ALLOWED_MODULES.includes(doc.module) || doc.deleted_at !== null) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  // Handle Google Drive document (external source)
  if (doc.source_type === 'google_drive') {
    const previewUrl = toGoogleDrivePreviewUrl(doc.external_url);
    return {
      isExternal: true,
      sourceType: 'google_drive',
      externalUrl: doc.external_url,
      previewUrl,
      title: doc.title,
      module: doc.module,
    };
  }

  const uploadRoot = path.resolve(env.upload.dir);
  const absolutePath = path.resolve(uploadRoot, doc.file_path);
  const relativePath = path.relative(uploadRoot, absolutePath);

  // Security check: ensure path does not traverse outside uploadRoot
  if (
    !relativePath ||
    relativePath === '..' ||
    relativePath.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativePath)
  ) {
    throw new AppError('FORBIDDEN', 403, 'Akses berkas tidak valid.');
  }

  // Check physical file existence (AC-2.11)
  try {
    await fs.promises.access(absolutePath, fs.constants.R_OK);
  } catch {
    throw new AppError('NOT_FOUND', 404, 'Berkas fisik tidak ditemukan di server.');
  }

  return {
    isExternal: false,
    sourceType: 'file',
    absolutePath,
    fileName: doc.file_name,
    fileType: doc.file_type,
    fileSize: doc.file_size,
    title: doc.title,
    module: doc.module,
  };
}

/**
 * Updates document metadata with ownership and division authorization.
 *
 * @param {object} params
 * @param {number} params.documentId
 * @param {object} params.user Current user { user_id, role_id }
 * @param {object} params.body Update fields
 * @param {object} [params.requestContext] Request network context { ip, userAgent }
 * @returns {Promise<object>}
 */
async function updateDocument({ documentId, user, body, requestContext = {} }) {
  // Explicit 3-role allowlist check before any DB lookup (fail-closed)
  assertValidAuthenticatedRole(user);

  const doc = await documentRepository.findById(documentId);
  if (!doc || !ALLOWED_MODULES.includes(doc.module) || doc.deleted_at !== null) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  // Authorization check (AC-2.12, AC-4.12)
  if (user.role_id === ROLE_ID.STAFF) {
    if (doc.uploader.user_id !== user.user_id) {
      throw new AppError('FORBIDDEN', 403, 'Anda hanya dapat mengedit dokumen milik Anda sendiri.');
    }

    const { allowedSections } = await resolveStaffAllowedSections(user);
    if (!allowedSections.includes(Number(doc.section.section_id))) {
      throw new AppError(
        'FORBIDDEN',
        403,
        'Anda tidak memiliki kewenangan mengedit dokumen di luar seksi divisi Anda.'
      );
    }
  } else if (!isAdminEquivalentRole(user.role_id)) {
    throw new AppError('FORBIDDEN', 403, 'Anda tidak memiliki akses ke fitur ini.');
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

  if (body.external_url !== undefined) {
    if (doc.source_type === 'google_drive') {
      const externalUrl = validateGoogleDriveUrl(body.external_url);
      if (externalUrl !== doc.external_url) {
        updateData.externalUrl = externalUrl;
      }
    }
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
 * Soft deletes a document. (Admin & Super Admin only)
 * Moves the document to Trash by setting deleted_at = UTC_TIMESTAMP() and deleted_by = user.user_id.
 * Preserves the original physical file, tags, and search index records.
 *
 * @param {object} params
 * @param {number} params.documentId
 * @param {object} params.user Current user
 * @param {object} [params.requestContext] Request network context { ip, userAgent }
 * @returns {Promise<object>}
 */
async function deleteDocument({ documentId, user, requestContext = {} }) {
  if (!user || !Number.isInteger(user.role_id)) {
    throw new AppError('UNAUTHENTICATED', 401, 'Autentikasi diperlukan.');
  }

  if (!isAdminEquivalentRole(user.role_id)) {
    throw new AppError(
      'FORBIDDEN',
      403,
      'Hanya Admin atau Super Admin yang berwenang menghapus dokumen.'
    );
  }

  const parsedId = parseInt(documentId, 10);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Acquire row lock and verify existence within transaction
    const doc = await documentRepository.findByIdForUpdate(parsedId, conn);
    if (!doc || !ALLOWED_MODULES.includes(doc.module) || doc.deleted_at !== null) {
      throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
    }

    // 2. Perform soft delete in database (idempotent, records actor and UTC timestamp)
    const actorId = Number.isInteger(user.user_id) ? user.user_id : null;
    const deleted = await documentRepository.softDeleteById(parsedId, actorId, conn);
    if (!deleted) {
      throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
    }

    // CRITICAL (Soft Delete):
    // - DO NOT unlink physical file (safeUnlink is intentionally omitted)
    // - DO NOT clear document tags (setTags is intentionally omitted)
    // - DO NOT delete search index (index is preserved per Rule D-06)

    await activityLogService.logActivity(
      {
        action: 'DOCUMENT_DELETED',
        entityType: 'document',
        entityId: parsedId,
        description: `Memindahkan dokumen '${doc.title}' ke tempat sampah`,
        actor: user,
        metadata: {
          document_id: parsedId,
          title: doc.title,
          module: doc.module,
          section_name: doc.section?.section_name || doc.section_name,
          category_name: doc.category?.category_name || doc.category_name,
          file_name: doc.file_name,
        },
        requestContext,
      },
      conn
    );

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  return {
    document_id: parsedId,
    message: 'Dokumen berhasil dipindahkan ke tempat sampah.',
  };
}

/**
 * Restores a soft-deleted document from Trash. (Super Admin only)
 * Verifies that the original physical file exists and is readable on server before restoring.
 *
 * @param {object|number} params Object containing documentId and user, or documentId number
 * @param {number} [params.documentId]
 * @param {object} [params.user] Current authenticated user
 * @returns {Promise<object>}
 */
async function restoreDocument(params) {
  const documentId =
    typeof params === 'object' && params !== null ? params.documentId : params;
  const user =
    typeof params === 'object' && params !== null ? params.user : null;
  const requestContext =
    typeof params === 'object' && params !== null && params.requestContext
      ? params.requestContext
      : {};

  if (user) {
    assertValidAuthenticatedRole(user);
    if (user.role_id !== ROLE_ID.SUPER_ADMIN) {
      throw new AppError(
        'FORBIDDEN',
        403,
        'Hanya Super Admin yang berwenang memulihkan dokumen dari tempat sampah.'
      );
    }
  }

  const parsedId = parseInt(documentId, 10);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Acquire row lock and fetch document state within transaction
    const doc = await documentRepository.findByIdForUpdate(parsedId, conn);
    if (!doc || !ALLOWED_MODULES.includes(doc.module)) {
      throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
    }

    // 2. Verify document is currently deleted (in trash)
    if (doc.deleted_at === null) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        'Dokumen ini sudah dalam kondisi aktif.'
      );
    }

    // 3. Resolve physical file path and verify security boundary (for physical files only)
    if (doc.source_type !== 'google_drive') {
      const uploadRoot = path.resolve(env.upload.dir);
      const absolutePath = path.resolve(uploadRoot, doc.file_path);

      if (!absolutePath.startsWith(uploadRoot)) {
        throw new AppError('FORBIDDEN', 403, 'Akses berkas tidak valid.');
      }

      // 4. Verify physical file exists and is readable on disk before database update
      try {
        await fs.promises.access(absolutePath, fs.constants.R_OK);
      } catch (_accessErr) {
        throw new AppError(
          'CONFLICT',
          409,
          'Berkas fisik dokumen tidak ditemukan di server. Pemulihan dibatalkan demi menjaga integritas sistem.'
        );
      }
    }

    // 5. Verify related section and category still exist in database
    const sectionId = Number(doc.section_id || doc.section?.section_id);
    const categoryId = Number(doc.category_id || doc.category?.category_id);

    if (!Number.isInteger(sectionId) || sectionId <= 0 || !Number.isInteger(categoryId) || categoryId <= 0) {
      throw new AppError(
        'CONFLICT',
        409,
        'Seksi atau kategori asal dokumen tidak ditemukan di sistem. Pemulihan dibatalkan.'
      );
    }

    const [sectionExists, categoryExists] = await Promise.all([
      sectionRepository.findById(sectionId),
      categoryRepository.findById(categoryId),
    ]);
    if (!sectionExists || !categoryExists) {
      throw new AppError(
        'CONFLICT',
        409,
        'Seksi atau kategori asal dokumen tidak ditemukan di sistem. Pemulihan dibatalkan.'
      );
    }

    // 6. Execute atomic restore in database
    const restored = await documentRepository.restoreById(parsedId, conn);
    if (!restored) {
      throw new AppError(
        'CONFLICT',
        409,
        'Gagal memulihkan dokumen karena status dokumen telah berubah secara konkuren.'
      );
    }

    await activityLogService.logActivity(
      {
        action: 'DOCUMENT_RESTORED',
        entityType: 'document',
        entityId: parsedId,
        description: `Memulihkan dokumen '${doc.title}' dari tempat sampah`,
        actor: user,
        metadata: {
          document_id: parsedId,
          title: doc.title,
          module: doc.module,
          section_name: doc.section?.section_name || doc.section_name,
          category_name: doc.category?.category_name || doc.category_name,
          file_name: doc.file_name,
        },
        requestContext,
      },
      conn
    );

    await conn.commit();

    return {
      document_id: parsedId,
      title: doc.title,
      restored: true,
      message: 'Dokumen berhasil dipulihkan dari tempat sampah.',
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Retrieves paginated list of soft-deleted documents (Trash).
 *
 * @param {object} [params={}]
 * @param {number|string} [params.page=1]
 * @param {number|string} [params.limit=10]
 * @param {string} [params.search]
 * @param {object} [params.user] Current authenticated user
 * @returns {Promise<object>}
 */
async function getTrashDocuments(params = {}) {
  if (params.user) {
    assertValidAuthenticatedRole(params.user);
    if (params.user.role_id !== ROLE_ID.SUPER_ADMIN) {
      throw new AppError(
        'FORBIDDEN',
        403,
        'Hanya Super Admin yang berwenang mengakses daftar dokumen tempat sampah.'
      );
    }
  }

  const page = Math.max(1, parseInt(params.page, 10) || 1);
  const rawLimit = parseInt(params.limit, 10) || 10;
  const limit = Math.min(Math.max(1, rawLimit), MAX_PAGINATION_LIMIT);
  const search = params.search ? String(params.search).trim() : undefined;

  const { items, totalItems } = await documentRepository.findTrash({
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
 * Re-indexes a document on-demand through search service.
 *
 * @param {object} params
 * @param {number} params.documentId
 * @param {object} params.user Current user
 * @returns {Promise<object>}
 */
async function reindexDocument({ documentId, user }) {
  // Explicit 3-role allowlist check before any DB lookup (fail-closed)
  assertValidAuthenticatedRole(user);

  const doc = await documentRepository.findById(documentId);
  if (!doc || !ALLOWED_MODULES.includes(doc.module) || doc.deleted_at !== null) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  if (user.role_id === ROLE_ID.STAFF) {
    if (doc.uploader.user_id !== user.user_id) {
      throw new AppError('FORBIDDEN', 403, 'Anda hanya dapat mengindeks ulang dokumen milik Anda sendiri.');
    }

    const { allowedSections } = await resolveStaffAllowedSections(user);
    if (!allowedSections.includes(Number(doc.section.section_id))) {
      throw new AppError(
        'FORBIDDEN',
        403,
        'Anda tidak memiliki kewenangan mengindeks dokumen di luar seksi divisi Anda.'
      );
    }
  } else if (!isAdminEquivalentRole(user.role_id)) {
    throw new AppError('FORBIDDEN', 403, 'Anda tidak memiliki akses ke fitur ini.');
  }

  const indexResult = await searchService.indexDocument(documentId);
  if (indexResult && indexResult.success === false) {
    try {
      await documentRepository.update(documentId, { indexStatus: 'failed' });
    } catch {}
  }
  const updatedDoc = await documentRepository.findById(documentId);

  return {
    document_id: documentId,
    index_status: updatedDoc ? updatedDoc.index_status : 'unknown',
    result: indexResult,
  };
}

/**
 * Replaces the physical file of an existing document in-place. (Admin & Super Admin only)
 * Updates file_path, file_name, file_size, file_type, and resets index_status.
 * Preserves document_id, created_at, user_id, module, section, tags, and document_photos.
 * Triggers automatic re-indexing via search service.
 *
 * @param {object} params
 * @param {number} params.documentId
 * @param {object} params.user Current user
 * @param {object} params.file Multer file object
 * @param {object} [params.requestContext] Request network context { ip, userAgent }
 * @returns {Promise<object>}
 */
async function replaceDocumentFile({ documentId, user, file, requestContext = {} }) {
  assertValidAuthenticatedRole(user);

  if (!isAdminEquivalentRole(user.role_id)) {
    if (file && file.path) {
      await safeUnlink(file.path);
    }
    throw new AppError(
      'FORBIDDEN',
      403,
      'Hanya Admin atau Super Admin yang berwenang mengganti berkas fisik dokumen.'
    );
  }

  const parsedId = parseInt(documentId, 10);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    if (file && file.path) {
      await safeUnlink(file.path);
    }
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  if (!file) {
    throw new AppError('VALIDATION_ERROR', 400, 'Berkas dokumen baru wajib diunggah.', [
      { field: 'file', message: 'Berkas dokumen baru wajib diunggah.' },
    ]);
  }

  const doc = await documentRepository.findById(parsedId);
  if (!doc || !ALLOWED_MODULES.includes(doc.module) || doc.deleted_at !== null) {
    await safeUnlink(file.path);
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  if (doc.source_type !== 'file') {
    await safeUnlink(file.path);
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Penggantian berkas hanya dapat dilakukan untuk dokumen bertipe berkas lokal.'
    );
  }

  const ext = path.extname(file.originalname).toLowerCase();
  const initialIndexStatus = ['.xlsx', '.pptx'].includes(ext) ? 'no_text' : 'pending';

  const sanitizedOriginalName = path
    .basename(file.originalname)
    .replace(/[\/\\]/g, '')
    .substring(0, 255);

  const yearFolder = new Date().getUTCFullYear().toString();
  const relativeFilePath = `documents/${yearFolder}/${file.filename}`;
  const fileMimeType = file.mimetype;
  const fileSize = file.size;
  const oldRelativeFilePath = doc.file_path;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    await documentRepository.update(
      parsedId,
      {
        filePath: relativeFilePath,
        fileName: sanitizedOriginalName,
        fileType: fileMimeType,
        fileSize,
        indexStatus: initialIndexStatus,
      },
      conn
    );

    await activityLogService.logActivity(
      {
        action: 'DOCUMENT_FILE_REPLACED',
        entityType: 'document',
        entityId: parsedId,
        description: `Mengganti berkas fisik dokumen '${doc.title}' dengan '${sanitizedOriginalName}'`,
        actor: user,
        metadata: {
          old_file_name: doc.file_name,
          new_file_name: sanitizedOriginalName,
          old_file_size: doc.file_size,
          new_file_size: fileSize,
          old_file_path: oldRelativeFilePath,
          new_file_path: relativeFilePath,
        },
      },
      conn
    );

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    // Rollback: safe unlink the newly uploaded file to prevent orphans
    await safeUnlink(file.path);
    throw err;
  } finally {
    conn.release();
  }

  // Safe cleanup: only unlink the old file AFTER database transaction has committed successfully
  if (oldRelativeFilePath && oldRelativeFilePath !== relativeFilePath) {
    try {
      const otherRefs = await documentRepository.countOtherFileReferences(
        oldRelativeFilePath,
        parsedId
      );
      if (otherRefs === 0) {
        await safeUnlinkRelativeFile(oldRelativeFilePath);
      }
    } catch (cleanErr) {
      console.warn(
        `[CLEANUP_WARNING] Gagal menghapus berkas lama ${oldRelativeFilePath}:`,
        cleanErr.message
      );
    }
  }

  // Search service automatic re-indexing
  let indexResult = null;
  let reindexError = null;

  if (initialIndexStatus !== 'no_text') {
    try {
      indexResult = await searchService.indexDocument(parsedId);
      if (indexResult && indexResult.success === false) {
        reindexError = indexResult.error || 'Pengindeksan teks gagal pada search service.';
        await documentRepository.update(parsedId, { indexStatus: 'failed' });
      }
    } catch (idxErr) {
      reindexError = idxErr.message;
      try {
        await documentRepository.update(parsedId, { indexStatus: 'failed' });
      } catch {}
      console.warn(
        `[SEARCH_SERVICE] Re-index failed after file replacement for document ${parsedId}:`,
        idxErr.message
      );
    }
  }

  const updatedDoc = await documentRepository.findById(parsedId);

  return {
    document_id: parsedId,
    file_name: sanitizedOriginalName,
    file_size: fileSize,
    file_type: fileMimeType,
    index_status: updatedDoc ? updatedDoc.index_status : initialIndexStatus,
    reindex_result: indexResult,
    reindex_error: reindexError,
    message: reindexError
      ? 'Berkas dokumen berhasil diganti, namun pengindeksan teks gagal. Silakan gunakan tombol Indeks Ulang.'
      : 'Berkas dokumen berhasil diganti dan diindeks ulang.',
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
    return sanitizeSearchServiceResult(result, page, limit);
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
 * Triggers a controlled, full-corpus reindex (Decision 2). Admin & Super Admin only.
 *
 * @param {object} params
 * @param {object} params.user Current user
 * @param {string} [params.module] Target module
 * @returns {Promise<object>}
 */
async function reindexCorpus({ user, module: moduleName }) {
  if (!user || !Number.isInteger(user.role_id)) {
    throw new AppError('UNAUTHENTICATED', 401, 'Autentikasi diperlukan.');
  }

  if (!isAdminEquivalentRole(user.role_id)) {
    throw new AppError(
      'FORBIDDEN',
      403,
      'Hanya Admin atau Super Admin yang berwenang melakukan re-index massal korpus.'
    );
  }

  return searchService.reindexCorpus({ module: moduleName });
}

/**
 * Retrieves the complete lifecycle audit trail for a specific document.
 * Enforces role-based authorization:
 * - Super Admin: universal access to active and trash documents.
 * - Admin: access to active documents across all modules.
 * - Staff: access to active documents within their allowed division sections only.
 * - Trash documents are strictly restricted to Super Admin only.
 *
 * @param {number|string} documentId
 * @param {object} user Authenticated user
 * @returns {Promise<Array<object>>}
 */
async function getDocumentAuditTrail(documentId, user) {
  // 1. Explicit 3-role allowlist validation (fail-closed)
  assertValidAuthenticatedRole(user);

  // 2. Validate documentId format
  const parsedId = parseInt(documentId, 10);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  // 3. Retrieve document record from repository
  const doc = await documentRepository.findById(parsedId);
  if (!doc || !ALLOWED_MODULES.includes(doc.module)) {
    throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
  }

  // 4. Trash access authorization
  const isDeleted = doc.deleted_at !== null;
  if (isDeleted) {
    if (user.role_id !== ROLE_ID.SUPER_ADMIN) {
      throw new AppError(
        'FORBIDDEN',
        403,
        'Anda tidak memiliki akses ke riwayat dokumen di tempat sampah.'
      );
    }
  } else {
    // 5. Active document authorization for Staff
    if (user.role_id === ROLE_ID.STAFF) {
      const { allowedSections } = await resolveStaffAllowedSections(user);
      const docSectionId = Number(doc.section?.section_id || doc.section_id);
      if (!allowedSections.includes(docSectionId)) {
        throw new AppError(
          'FORBIDDEN',
          403,
          'Anda tidak memiliki kewenangan mengakses riwayat dokumen di luar seksi divisi Anda.'
        );
      }
    }
  }

  // 6. Query chronological audit trail from repository via service
  return activityLogService.getDocumentAuditTrail(parsedId);
}

module.exports = {
  assertValidAuthenticatedRole,
  resolveStaffAllowedSections,
  assertDocumentUploadCapability,
  getDocuments,
  getTrashDocuments,
  searchDocuments,
  reindexCorpus,
  uploadDocument,
  getDocumentById,
  getDocumentForDownload,
  getDocumentForPreview,
  toGoogleDrivePreviewUrl,
  getDocumentAuditTrail,
  updateDocument,
  deleteDocument,
  restoreDocument,
  reindexDocument,
  replaceDocumentFile,
  validateGoogleDriveUrl,
};
