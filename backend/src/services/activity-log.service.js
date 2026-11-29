'use strict';

/**
 * services/activity-log.service.js
 * Core business service for recording and retrieving Activity Logs (Revision 2).
 *
 * Responsibilities:
 * - Validates action codes against the 20 canonical events catalog.
 * - Validates entity types.
 * - Normalizes actor context from verified authentication state.
 * - Sanitizes client context (IP address and User-Agent).
 * - Enforces strict per-action metadata allowlists to prevent credential leakage.
 * - Forwards database connections without managing or swallowing transactions.
 * - Validates administrative query filters and enforces Super Admin authorization.
 */

const activityLogRepository = require('../repositories/activity-log.repository');
const { ROLE_ID } = require('../constants/roles');
const { AppError } = require('../middleware/errorHandler');

/**
 * Canonical Document Audit Trail catalog.
 * Covers document lifecycle and attachment photo events.
 */
const CANONICAL_ACTIONS = Object.freeze([
  'DOCUMENT_UPLOADED',
  'DOCUMENT_DELETED',
  'DOCUMENT_RESTORED',
  'DOCUMENT_PHOTOS_ADDED',
  'DOCUMENT_PHOTO_DELETED',
  'DOCUMENT_FILE_REPLACED',
]);

/**
 * Recognized entity types: strictly document only.
 */
const CANONICAL_ENTITY_TYPES = Object.freeze([
  'document',
]);

/**
 * Strict Metadata Allowlists per Action.
 * Any key not explicitly defined in the allowlist is discarded.
 */
const METADATA_ALLOWLIST_BY_ACTION = Object.freeze({
  DOCUMENT_UPLOADED: Object.freeze([
    'title',
    'module',
    'source_type',
    'external_url',
    'section_id',
    'section_name',
    'category_id',
    'category_name',
    'file_name',
    'file_size',
    'tags',
  ]),
  DOCUMENT_DELETED: Object.freeze([
    'document_id',
    'title',
    'module',
    'section_name',
    'category_name',
    'file_name',
  ]),
  DOCUMENT_RESTORED: Object.freeze([
    'document_id',
    'title',
    'module',
    'section_name',
    'category_name',
    'file_name',
  ]),
  DOCUMENT_PHOTOS_ADDED: Object.freeze([
    'document_id',
    'photo_count',
    'file_names',
  ]),
  DOCUMENT_PHOTO_DELETED: Object.freeze([
    'document_id',
    'photo_id',
    'file_name',
  ]),
  DOCUMENT_FILE_REPLACED: Object.freeze([
    'document_id',
    'title',
    'old_file_name',
    'new_file_name',
    'new_file_size',
    'new_file_type',
  ]),
});

/**
 * Sanitizes metadata against the per-action allowlist.
 * Ensures passwords, tokens, hashes, and secrets are strictly eliminated.
 *
 * @param {string} action
 * @param {object|null|undefined} rawMetadata
 * @returns {object|null} Sanitized metadata object or null
 */
function sanitizeMetadata(action, rawMetadata) {
  if (!rawMetadata || typeof rawMetadata !== 'object' || Array.isArray(rawMetadata)) {
    return null;
  }

  const allowedKeys = METADATA_ALLOWLIST_BY_ACTION[action];
  if (!allowedKeys || allowedKeys.length === 0) {
    return null;
  }

  const sanitized = {};
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(rawMetadata, key)) {
      const val = rawMetadata[key];
      if (val === undefined || val === null) {
        continue;
      }

      // Safe primitive string handling
      if (typeof val === 'string') {
        sanitized[key] = val.slice(0, 500);
      } else if (typeof val === 'number') {
        if (Number.isFinite(val)) {
          sanitized[key] = val;
        }
      } else if (typeof val === 'boolean') {
        sanitized[key] = val;
      } else if (Array.isArray(val)) {
        // Only allow flat arrays of safe strings or numbers (e.g. tags, updated_fields)
        sanitized[key] = val
          .filter((item) => typeof item === 'string' || (typeof item === 'number' && Number.isFinite(item)))
          .map((item) => (typeof item === 'string' ? item.slice(0, 100) : item))
          .slice(0, 50);
      }
      // Functions, nested objects, symbols, or unapproved types are silently dropped
    }
  }

  return Object.keys(sanitized).length > 0 ? sanitized : null;
}

/**
 * Sanitizes client request context (IP address and User-Agent).
 *
 * @param {object|import('express').Request|null|undefined} requestContext
 * @returns {{ ipAddress: string|null, userAgent: string|null }}
 */
function sanitizeClientContext(requestContext) {
  if (!requestContext || typeof requestContext !== 'object') {
    return { ipAddress: null, userAgent: null };
  }

  let rawIp = null;
  let rawUa = null;

  // Support Express Request instance or plain context object
  rawIp =
    requestContext.ip ||
    requestContext.ipAddress ||
    (requestContext.socket ? requestContext.socket.remoteAddress : null);
  rawUa =
    (requestContext.headers ? requestContext.headers['user-agent'] : null) ||
    requestContext.userAgent ||
    null;

  let ipAddress = null;
  if (typeof rawIp === 'string') {
    const trimmedIp = rawIp.trim();
    if (trimmedIp !== '') {
      ipAddress = trimmedIp.slice(0, 45);
    }
  }

  let userAgent = null;
  if (typeof rawUa === 'string') {
    // Strip non-printable ASCII control characters (0x00 - 0x1F and 0x7F)
    const sanitizedUa = rawUa.replace(/[\x00-\x1F\x7F]/g, '').trim();
    if (sanitizedUa !== '') {
      userAgent = sanitizedUa.slice(0, 255);
    }
  }

  return { ipAddress, userAgent };
}

/**
 * Normalizes actor context from verified server authentication session.
 * Never accepts actor identity claims from the user's request body.
 *
 * @param {string} action
 * @param {object|null|undefined} actor Verified user object from req.user / req.authSafeUser
 * @param {object|null|undefined} metadata Raw metadata for fallback extraction (LOGIN_FAILED)
 * @returns {{ userId: number|null, actorNameSnapshot: string|null, actorEmailSnapshot: string|null, actorRoleSnapshot: string|null }}
 */
function normalizeActor(action, actor, metadata) {
  if (action === 'LOGIN_FAILED') {
    // Unauthenticated security event: actor is null, email snapshot is attempted email
    let attemptedEmail = null;
    if (metadata && typeof metadata.attempted_email === 'string') {
      attemptedEmail = metadata.attempted_email.trim().toLowerCase().slice(0, 255);
    } else if (actor && typeof actor.email === 'string') {
      attemptedEmail = actor.email.trim().toLowerCase().slice(0, 255);
    }

    return {
      userId: null,
      actorNameSnapshot: null,
      actorEmailSnapshot: attemptedEmail || null,
      actorRoleSnapshot: null,
    };
  }

  if (!actor || typeof actor !== 'object') {
    return {
      userId: null,
      actorNameSnapshot: null,
      actorEmailSnapshot: null,
      actorRoleSnapshot: null,
    };
  }

  const rawUserId = Number(actor.user_id);
  const userId = Number.isInteger(rawUserId) && rawUserId > 0 ? rawUserId : null;

  const actorNameSnapshot = typeof actor.full_name === 'string'
    ? actor.full_name.trim().slice(0, 150)
    : typeof actor.name === 'string'
      ? actor.name.trim().slice(0, 150)
      : null;

  const actorEmailSnapshot = typeof actor.email === 'string'
    ? actor.email.trim().toLowerCase().slice(0, 255)
    : null;

  let actorRoleSnapshot = typeof actor.role_name === 'string'
    ? actor.role_name.trim().slice(0, 50)
    : typeof actor.role === 'string'
      ? actor.role.trim().slice(0, 50)
      : (actor.role && typeof actor.role.role_name === 'string')
        ? actor.role.role_name.trim().slice(0, 50)
        : null;

  if (!actorRoleSnapshot && Number.isInteger(actor.role_id)) {
    if (actor.role_id === ROLE_ID.ADMIN) actorRoleSnapshot = 'Admin';
    else if (actor.role_id === ROLE_ID.STAFF) actorRoleSnapshot = 'Staff';
    else if (actor.role_id === ROLE_ID.SUPER_ADMIN) actorRoleSnapshot = 'Super Admin';
  }

  return {
    userId,
    actorNameSnapshot,
    actorEmailSnapshot,
    actorRoleSnapshot,
  };
}

/**
 * Primary entry point for logging an activity event in the system.
 * Validates inputs, sanitizes metadata, extracts safe client context,
 * and passes the record to the repository.
 *
 * @param {object} params
 * @param {string} params.action Canonical action code
 * @param {string} params.entityType Target entity category
 * @param {number|null} [params.entityId] ID of target entity
 * @param {string} params.description Human-readable summary in Indonesian
 * @param {object|null} [params.actor] Verified server actor context
 * @param {object|null} [params.metadata] Contextual details subject to allowlist
 * @param {object|null} [params.requestContext] Express req or { ip, userAgent }
 * @param {import('mysql2/promise').Connection|import('mysql2/promise').Pool} [connection] Optional transaction connection
 * @returns {Promise<number>} Inserted activity_log_id
 */
async function logActivity(params, connection) {
  if (!params || typeof params !== 'object') {
    throw new AppError('VALIDATION_ERROR', 400, 'Parameter log aktivitas wajib diisi.');
  }

  const {
    action,
    entityType,
    entityId,
    description,
    actor,
    metadata,
    requestContext,
  } = params;

  // 1. Validate action against canonical catalog
  if (!action || !CANONICAL_ACTIONS.includes(action)) {
    throw new AppError('VALIDATION_ERROR', 400, `Aksi aktivitas '${action}' tidak valid atau tidak terdaftar.`);
  }

  // 2. Validate entity type
  if (!entityType || !CANONICAL_ENTITY_TYPES.includes(entityType)) {
    throw new AppError('VALIDATION_ERROR', 400, `Tipe entitas '${entityType}' tidak valid.`);
  }

  // 3. Validate description
  if (!description || typeof description !== 'string' || description.trim() === '') {
    throw new AppError('VALIDATION_ERROR', 400, 'Deskripsi aktivitas wajib diisi.');
  }
  const cleanDescription = description.trim().slice(0, 255);

  // 4. Sanitize metadata via strict allowlist
  const cleanMetadataObj = sanitizeMetadata(action, metadata);
  const metadataJson = cleanMetadataObj ? JSON.stringify(cleanMetadataObj) : null;

  // 5. Normalize actor context
  const { userId, actorNameSnapshot, actorEmailSnapshot, actorRoleSnapshot } =
    normalizeActor(action, actor, metadata);

  // 6. Normalize client context
  const { ipAddress, userAgent } = sanitizeClientContext(requestContext);

  // 7. Parse entityId
  const rawEntityId = Number(entityId);
  const cleanEntityId = entityId !== undefined && entityId !== null && Number.isInteger(rawEntityId)
    ? rawEntityId
    : null;

  // 8. Call repository without swallowing errors
  return activityLogRepository.create(
    {
      userId,
      actorNameSnapshot,
      actorEmailSnapshot,
      actorRoleSnapshot,
      action,
      entityType,
      entityId: cleanEntityId,
      description: cleanDescription,
      metadataJson,
      ipAddress,
      userAgent,
    },
    connection
  );
}

/**
 * Retrieves paginated activity logs for the Super Admin dashboard.
 * Enforces role authorization (role_id = 3) and validates query filters.
 *
 * @param {object} queryParams
 * @param {object} currentUser Requesting user { user_id, role_id }
 * @param {import('mysql2/promise').Connection|import('mysql2/promise').Pool} [connection]
 * @returns {Promise<object>} Standard pagination envelope with logs array
 */
async function getActivityLogs(queryParams = {}, currentUser, connection) {
  // Enforce Super Admin authorization (AC-LOG-06)
  const roleId = Number(currentUser?.role_id ?? currentUser?.role?.role_id);
  if (!currentUser || roleId !== ROLE_ID.SUPER_ADMIN) {
    throw new AppError(
      'FORBIDDEN',
      403,
      'Akses ditolak. Hanya Super Admin yang berwenang melihat log aktivitas sistem.'
    );
  }

  // Validate pagination parameters (fallback to defaults if invalid or <= 0)
  const parsedPage = parseInt(queryParams.page, 10);
  const page = !Number.isNaN(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const parsedLimit = parseInt(queryParams.limit, 10);
  const limit = !Number.isNaN(parsedLimit) && parsedLimit > 0
    ? Math.min(50, parsedLimit)
    : 10;

  let action = undefined;
  if (queryParams.action && typeof queryParams.action === 'string') {
    const trimmed = queryParams.action.trim();
    if (trimmed !== '' && trimmed !== 'ALL') {
      if (!CANONICAL_ACTIONS.includes(trimmed)) {
        throw new AppError('VALIDATION_ERROR', 400, `Filter aksi '${trimmed}' tidak valid.`);
      }
      action = trimmed;
    }
  }

  let entityType = undefined;
  const rawEntityType = queryParams.entityType || queryParams.entity_type;
  if (rawEntityType && typeof rawEntityType === 'string') {
    const trimmed = rawEntityType.trim();
    if (trimmed !== '' && trimmed !== 'ALL') {
      if (!CANONICAL_ENTITY_TYPES.includes(trimmed)) {
        throw new AppError('VALIDATION_ERROR', 400, `Filter tipe entitas '${trimmed}' tidak valid.`);
      }
      entityType = trimmed;
    }
  }

  let userId = undefined;
  const rawUserId = queryParams.userId !== undefined ? queryParams.userId : queryParams.user_id;
  if (rawUserId !== undefined && rawUserId !== null && String(rawUserId).trim() !== '') {
    const parsedUserId = parseInt(rawUserId, 10);
    if (!Number.isInteger(parsedUserId) || parsedUserId <= 0) {
      throw new AppError('VALIDATION_ERROR', 400, 'Filter user_id harus berupa bilangan bulat positif.');
    }
    userId = parsedUserId;
  }

  let startDate = undefined;
  let endDate = undefined;

  const rawStartDate = queryParams.startDate || queryParams.start_date;
  const rawEndDate = queryParams.endDate || queryParams.end_date;

  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (rawStartDate && typeof rawStartDate === 'string' && rawStartDate.trim() !== '') {
    const startStr = rawStartDate.trim();
    if (!dateRegex.test(startStr) || isNaN(Date.parse(startStr))) {
      throw new AppError('VALIDATION_ERROR', 400, 'Format tanggal mulai tidak valid. Gunakan format YYYY-MM-DD.');
    }
    startDate = `${startStr} 00:00:00`;
  }

  if (rawEndDate && typeof rawEndDate === 'string' && rawEndDate.trim() !== '') {
    const endStr = rawEndDate.trim();
    if (!dateRegex.test(endStr) || isNaN(Date.parse(endStr))) {
      throw new AppError('VALIDATION_ERROR', 400, 'Format tanggal akhir tidak valid. Gunakan format YYYY-MM-DD.');
    }
    endDate = `${endStr} 23:59:59`;
  }

  if (startDate && endDate && startDate > endDate) {
    throw new AppError('VALIDATION_ERROR', 400, 'Tanggal mulai tidak boleh lebih besar dari tanggal akhir.');
  }

  let search = undefined;
  if (queryParams.search && typeof queryParams.search === 'string') {
    const trimmed = queryParams.search.trim();
    if (trimmed !== '') {
      if (trimmed.length > 100) {
        throw new AppError('VALIDATION_ERROR', 400, 'Kata kunci pencarian maksimal 100 karakter.');
      }
      search = trimmed;
    }
  }

  let sortOrder = 'DESC';
  const rawSortOrder = queryParams.sortOrder || queryParams.sort_order;
  if (rawSortOrder !== undefined && rawSortOrder !== null && String(rawSortOrder).trim() !== '') {
    const trimmedSort = String(rawSortOrder).trim().toUpperCase();
    if (trimmedSort !== 'ASC' && trimmedSort !== 'DESC') {
      throw new AppError('VALIDATION_ERROR', 400, "Parameter sort_order harus berupa 'ASC' atau 'DESC'.");
    }
    sortOrder = trimmedSort;
  }

  return activityLogRepository.findAndCountAll(
    {
      page,
      limit,
      action,
      entityType,
      userId,
      startDate,
      endDate,
      search,
      sortOrder,
    },
    connection
  );
}

/**
 * Retrieves single activity log details for Super Admin inspection.
 *
 * @param {number|string} activityLogId
 * @param {object} currentUser Requesting user { user_id, role_id }
 * @param {import('mysql2/promise').Connection|import('mysql2/promise').Pool} [connection]
 * @returns {Promise<object>} Activity log detail
 */
async function getActivityLogById(activityLogId, currentUser, connection) {
  const roleId = Number(currentUser?.role_id ?? currentUser?.role?.role_id);
  if (!currentUser || roleId !== ROLE_ID.SUPER_ADMIN) {
    throw new AppError(
      'FORBIDDEN',
      403,
      'Akses ditolak. Hanya Super Admin yang berwenang melihat log aktivitas sistem.'
    );
  }

  const parsedId = parseInt(activityLogId, 10);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID log aktivitas tidak valid.');
  }

  const log = await activityLogRepository.findById(parsedId, connection);
  if (!log) {
    throw new AppError('NOT_FOUND', 404, 'Catatan log aktivitas tidak ditemukan.');
  }

  return log;
}

/**
 * Retrieves the complete lifecycle audit trail for a document ID.
 *
 * @param {number|string} documentId
 * @returns {Promise<Array<object>>}
 */
async function getDocumentAuditTrail(documentId) {
  const parsedId = parseInt(documentId, 10);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID dokumen tidak valid.');
  }

  return activityLogRepository.findByDocumentId(parsedId);
}

module.exports = {
  CANONICAL_ACTIONS,
  CANONICAL_ENTITY_TYPES,
  METADATA_ALLOWLIST_BY_ACTION,
  sanitizeMetadata,
  sanitizeClientContext,
  normalizeActor,
  logActivity,
  getActivityLogs,
  getActivityLogById,
  getDocumentAuditTrail,
};

