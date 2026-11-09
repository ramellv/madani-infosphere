'use strict';

/**
 * repositories/activity-log.repository.js
 * Parameterized database queries for the activity_logs table (Revision 2).
 *
 * Implements an append-only audit trail:
 * - create() for inserting new activity log entries (supports optional external transaction connection).
 * - findAndCountAll() for paginated and filtered queries.
 * - findById() for single log entry retrieval.
 * - Intentionally DOES NOT provide update, delete, or truncate methods.
 */

const pool = require('../db/pool');

/**
 * Maps raw database activity_log row to clean, standardized object contract.
 *
 * @param {object|null} row
 * @returns {object|null}
 */
function toActivityLogObject(row) {
  if (!row) return null;

  let parsedMetadata = null;
  if (row.metadata !== null && row.metadata !== undefined) {
    if (typeof row.metadata === 'object') {
      parsedMetadata = row.metadata;
    } else if (typeof row.metadata === 'string') {
      try {
        parsedMetadata = JSON.parse(row.metadata);
      } catch {
        parsedMetadata = null;
      }
    }
  }

  return {
    activity_log_id: Number(row.activity_log_id),
    user_id: row.user_id !== null ? Number(row.user_id) : null,
    actor: {
      user_id: row.user_id !== null ? Number(row.user_id) : null,
      name: row.actor_name_snapshot || null,
      email: row.actor_email_snapshot || null,
      role: row.actor_role_snapshot || null,
    },
    action: row.action,
    entity_type: row.entity_type,
    entity_id: row.entity_id !== null ? Number(row.entity_id) : null,
    description: row.description,
    metadata: parsedMetadata,
    client: {
      ip_address: row.ip_address || null,
      user_agent: row.user_agent || null,
    },
    created_at: row.created_at,
  };
}

/**
 * Inserts a single activity log entry into activity_logs.
 * Supports running within an optional caller-managed database transaction connection.
 *
 * @param {object} logData
 * @param {number|null} [logData.userId]
 * @param {string|null} [logData.actorNameSnapshot]
 * @param {string|null} [logData.actorEmailSnapshot]
 * @param {string|null} [logData.actorRoleSnapshot]
 * @param {string} logData.action
 * @param {string} logData.entityType
 * @param {number|null} [logData.entityId]
 * @param {string} logData.description
 * @param {string|null} [logData.metadataJson] Valid JSON string or null
 * @param {string|null} [logData.ipAddress]
 * @param {string|null} [logData.userAgent]
 * @param {import('mysql2/promise').Connection|import('mysql2/promise').Pool} [connection]
 * @returns {Promise<number>} Inserted activity_log_id
 */
async function create(logData, connection) {
  const db = connection || pool;
  const sql = `
    INSERT INTO activity_logs (
      user_id,
      actor_name_snapshot,
      actor_email_snapshot,
      actor_role_snapshot,
      action,
      entity_type,
      entity_id,
      description,
      metadata,
      ip_address,
      user_agent
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  const params = [
    logData.userId !== undefined && logData.userId !== null ? Number(logData.userId) : null,
    logData.actorNameSnapshot || null,
    logData.actorEmailSnapshot || null,
    logData.actorRoleSnapshot || null,
    logData.action,
    logData.entityType,
    logData.entityId !== undefined && logData.entityId !== null ? Number(logData.entityId) : null,
    logData.description,
    logData.metadataJson !== undefined && logData.metadataJson !== null ? logData.metadataJson : null,
    logData.ipAddress || null,
    logData.userAgent || null,
  ];

  const [result] = await db.query(sql, params);
  return Number(result.insertId);
}

/**
 * Retrieves paginated activity logs matching filter criteria.
 *
 * @param {object} params
 * @param {number} [params.page=1]
 * @param {number} [params.limit=10]
 * @param {string} [params.action]
 * @param {string} [params.entityType]
 * @param {number} [params.userId]
 * @param {string} [params.startDate] Format YYYY-MM-DD HH:mm:ss in UTC
 * @param {string} [params.endDate] Format YYYY-MM-DD HH:mm:ss in UTC
 * @param {string} [params.search] Free text search string
 * @param {string} [params.sortOrder='DESC'] 'ASC' or 'DESC'
 * @param {import('mysql2/promise').Connection|import('mysql2/promise').Pool} [connection]
 * @returns {Promise<{ logs: Array<object>, pagination: { total_items: number, total_pages: number, page: number, limit: number } }>}
 */
async function findAndCountAll(params = {}, connection) {
  const db = connection || pool;
  const conditions = [];
  const queryParams = [];

  if (params.action) {
    conditions.push('al.action = ?');
    queryParams.push(params.action);
  }

  if (params.entityType) {
    conditions.push('al.entity_type = ?');
    queryParams.push(params.entityType);
  }

  if (params.userId !== undefined && params.userId !== null) {
    conditions.push('al.user_id = ?');
    queryParams.push(Number(params.userId));
  }

  if (params.startDate) {
    conditions.push('al.created_at >= ?');
    queryParams.push(params.startDate);
  }

  if (params.endDate) {
    conditions.push('al.created_at <= ?');
    queryParams.push(params.endDate);
  }

  if (params.search && typeof params.search === 'string' && params.search.trim() !== '') {
    const term = `%${params.search.trim()}%`;
    conditions.push(
      '(al.description LIKE ? OR al.actor_name_snapshot LIKE ? OR al.actor_email_snapshot LIKE ?)'
    );
    queryParams.push(term, term, term);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // 1. Total items count query
  const countSql = `
    SELECT COUNT(*) AS total_items
    FROM activity_logs al
    ${whereClause}
  `;
  const [countRows] = await db.query(countSql, queryParams);
  const totalItems = countRows[0] ? Number(countRows[0].total_items) : 0;

  // 2. Data query with validated pagination bounds
  const page = Math.max(1, Number(params.page) || 1);
  const limit = Math.max(1, Math.min(50, Number(params.limit) || 10));
  const offset = (page - 1) * limit;

  // Enforce safe, validated sort direction (prevent SQL injection)
  const sortDirection = String(params.sortOrder).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

  const dataSql = `
    SELECT
      al.activity_log_id,
      al.user_id,
      al.actor_name_snapshot,
      al.actor_email_snapshot,
      al.actor_role_snapshot,
      al.action,
      al.entity_type,
      al.entity_id,
      al.description,
      al.metadata,
      al.ip_address,
      al.user_agent,
      al.created_at
    FROM activity_logs al
    ${whereClause}
    ORDER BY al.created_at ${sortDirection}, al.activity_log_id ${sortDirection}
    LIMIT ? OFFSET ?
  `;

  const dataParams = [...queryParams, limit, offset];
  const [rows] = await db.query(dataSql, dataParams);

  const totalPages = Math.ceil(totalItems / limit) || 1;

  return {
    logs: rows.map(toActivityLogObject),
    pagination: {
      page,
      limit,
      total_items: totalItems,
      total_pages: totalPages,
    },
  };
}

/**
 * Retrieves a single activity log entry by ID.
 *
 * @param {number} activityLogId
 * @param {import('mysql2/promise').Connection|import('mysql2/promise').Pool} [connection]
 * @returns {Promise<object|null>}
 */
async function findById(activityLogId, connection) {
  const db = connection || pool;
  const sql = `
    SELECT
      al.activity_log_id,
      al.user_id,
      al.actor_name_snapshot,
      al.actor_email_snapshot,
      al.actor_role_snapshot,
      al.action,
      al.entity_type,
      al.entity_id,
      al.description,
      al.metadata,
      al.ip_address,
      al.user_agent,
      al.created_at
    FROM activity_logs al
    WHERE al.activity_log_id = ?
    LIMIT 1
  `;

  const [rows] = await db.query(sql, [Number(activityLogId)]);
  if (rows.length === 0) {
    return null;
  }
  return toActivityLogObject(rows[0]);
}

/**
 * Retrieves the complete lifecycle audit trail for a specific document.
 * Ordered chronologically: created_at ASC, activity_log_id ASC.
 * Maps legacy DOCUMENT_SOFT_DELETED to DOCUMENT_DELETED for historical consistency.
 *
 * @param {number} documentId
 * @param {import('mysql2/promise').Connection|import('mysql2/promise').Pool} [connection]
 * @returns {Promise<Array<object>>}
 */
async function findByDocumentId(documentId, connection) {
  const db = connection || pool;
  const sql = `
    SELECT
      al.activity_log_id,
      CASE
        WHEN al.action = 'DOCUMENT_SOFT_DELETED' THEN 'DOCUMENT_DELETED'
        ELSE al.action
      END AS action,
      al.entity_id AS document_id,
      al.actor_name_snapshot,
      al.actor_email_snapshot,
      al.actor_role_snapshot,
      al.description,
      al.metadata,
      al.created_at
    FROM activity_logs al
    WHERE al.entity_type = 'document'
      AND al.entity_id = ?
      AND al.action IN (
        'DOCUMENT_UPLOADED',
        'DOCUMENT_DELETED',
        'DOCUMENT_SOFT_DELETED',
        'DOCUMENT_RESTORED',
        'DOCUMENT_PHOTOS_ADDED',
        'DOCUMENT_PHOTO_DELETED'
      )
    ORDER BY al.created_at ASC, al.activity_log_id ASC
  `;

  const [rows] = await db.query(sql, [Number(documentId)]);
  return rows.map((row) => {
    let parsedMetadata = null;
    if (row.metadata !== null && row.metadata !== undefined) {
      if (typeof row.metadata === 'object') {
        parsedMetadata = row.metadata;
      } else if (typeof row.metadata === 'string') {
        try {
          parsedMetadata = JSON.parse(row.metadata);
        } catch {
          parsedMetadata = null;
        }
      }
    }

    return {
      activity_log_id: Number(row.activity_log_id),
      action: row.action,
      document_id: Number(row.document_id),
      actor: {
        name: row.actor_name_snapshot || null,
        email: row.actor_email_snapshot || null,
        role: row.actor_role_snapshot || null,
      },
      description: row.description,
      metadata: parsedMetadata,
      created_at: row.created_at,
    };
  });
}

module.exports = {
  create,
  findAndCountAll,
  findById,
  findByDocumentId,
  toActivityLogObject,
};

