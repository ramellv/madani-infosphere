'use strict';

/**
 * repositories/document.repository.js
 * Parameterized database queries for documents and document_tags tables.
 */

const pool = require('../db/pool');

/**
 * Maps raw joined document row and tags array to clean document object.
 *
 * @param {object} row
 * @param {Array<object>} tags
 * @returns {object}
 */
function toDocumentObject(row, tags = []) {
  if (!row) return null;

  return {
    document_id: row.document_id,
    title: row.title,
    description: row.description,
    source_type: row.source_type || 'file',
    external_url: row.external_url || null,
    file_path: row.file_path || null,
    file_name: row.file_name || null,
    file_type: row.file_type || null,
    file_size: row.file_size !== undefined && row.file_size !== null ? row.file_size : null,
    year: row.year,
    references_link: row.references_link,
    index_status: row.index_status,
    module: row.module,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at || null,
    deleted_by: row.deleted_by || null,
    section: {
      section_id: row.section_id,
      section_name: row.section_name,
    },
    category: {
      category_id: row.category_id,
      category_name: row.category_name,
    },
    uploader: {
      user_id: row.user_id,
      full_name: row.uploader_name,
      division_name: row.division_name,
    },
    tags: tags.map((t) => ({
      tag_id: t.tag_id,
      tag_name: t.tag_name,
    })),
  };
}

/**
 * Finds active documents with filtering and pagination.
 * Excludes soft-deleted documents (d.deleted_at IS NULL).
 *
 * @param {object} filter
 * @param {string} [filter.module='program']
 * @param {number} [filter.sectionId]
 * @param {number} [filter.categoryId]
 * @param {number} [filter.year]
 * @param {string} [filter.search]
 * @param {number} [filter.page=1]
 * @param {number} [filter.limit=10]
 * @returns {Promise<{ items: Array<object>, totalItems: number }>}
 */
async function findAll({
  module: moduleName = 'program',
  sectionId,
  categoryId,
  year,
  search,
  page = 1,
  limit = 10,
}) {
  // Always filter out soft-deleted documents for active catalog/search
  const conditions = ['d.deleted_at IS NULL'];
  const params = [];

  // Filter by module if specified and not 'all' / null
  if (moduleName && moduleName !== 'all') {
    conditions.push('d.module = ?');
    params.push(moduleName);
  }

  if (sectionId !== undefined && sectionId !== null) {
    conditions.push('d.section_id = ?');
    params.push(sectionId);
  }

  if (categoryId !== undefined && categoryId !== null) {
    conditions.push('d.category_id = ?');
    params.push(categoryId);
  }

  if (year !== undefined && year !== null) {
    conditions.push('d.year = ?');
    params.push(year);
  }

  if (search && search.trim() !== '') {
    conditions.push('(d.title LIKE ? OR d.description LIKE ?)');
    const term = `%${search.trim()}%`;
    params.push(term, term);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // 1. Count query
  const countQuery = `
    SELECT COUNT(*) AS total
    FROM documents d
    ${whereClause}
  `;
  const [countResult] = await pool.query(countQuery, params);
  const totalItems = Number(countResult[0]?.total || 0);

  if (totalItems === 0) {
    return { items: [], totalItems: 0 };
  }

  // 2. Data query
  const offset = (page - 1) * limit;
  const dataQuery = `
    SELECT
      d.document_id,
      d.user_id,
      d.section_id,
      d.category_id,
      d.title,
      d.description,
      d.source_type,
      d.external_url,
      d.file_path,
      d.file_name,
      d.file_type,
      d.file_size,
      d.index_status,
      d.module,
      d.year,
      d.references_link,
      d.created_at,
      d.updated_at,
      d.deleted_at,
      d.deleted_by,
      s.section_name,
      c.category_name,
      u.full_name AS uploader_name,
      dv.division_name
    FROM documents d
    JOIN sections s ON d.section_id = s.section_id
    JOIN categories c ON d.category_id = c.category_id
    JOIN users u ON d.user_id = u.user_id
    JOIN divisions dv ON u.division_id = dv.division_id
    ${whereClause}
    ORDER BY d.created_at DESC, d.document_id DESC
    LIMIT ? OFFSET ?
  `;

  const queryParams = [...params, Number(limit), Number(offset)];
  const [rows] = await pool.query(dataQuery, queryParams);

  if (rows.length === 0) {
    return { items: [], totalItems };
  }

  // 3. Batch load tags for the fetched documents
  const docIds = rows.map((r) => r.document_id);
  const placeholders = docIds.map(() => '?').join(', ');
  const tagsQuery = `
    SELECT
      dt.document_id,
      t.tag_id,
      t.tag_name
    FROM document_tags dt
    JOIN tags t ON dt.tag_id = t.tag_id
    WHERE dt.document_id IN (${placeholders})
    ORDER BY t.tag_name ASC
  `;
  const [tagRows] = await pool.query(tagsQuery, docIds);

  const tagsByDocId = new Map();
  for (const tagRow of tagRows) {
    if (!tagsByDocId.has(tagRow.document_id)) {
      tagsByDocId.set(tagRow.document_id, []);
    }
    tagsByDocId.get(tagRow.document_id).push(tagRow);
  }

  const items = rows.map((row) =>
    toDocumentObject(row, tagsByDocId.get(row.document_id) || [])
  );

  return { items, totalItems };
}

/**
 * Finds a single document by ID including metadata, uploader, and tags.
 * Supports running within an optional database transaction connection.
 *
 * @param {number} documentId
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<object|null>}
 */
async function findById(documentId, connection) {
  const db = connection || pool;
  const query = `
    SELECT
      d.document_id,
      d.user_id,
      d.section_id,
      d.category_id,
      d.title,
      d.description,
      d.source_type,
      d.external_url,
      d.file_path,
      d.file_name,
      d.file_type,
      d.file_size,
      d.index_status,
      d.module,
      d.year,
      d.references_link,
      d.created_at,
      d.updated_at,
      d.deleted_at,
      d.deleted_by,
      s.section_name,
      c.category_name,
      u.full_name AS uploader_name,
      dv.division_name
    FROM documents d
    JOIN sections s ON d.section_id = s.section_id
    JOIN categories c ON d.category_id = c.category_id
    JOIN users u ON d.user_id = u.user_id
    JOIN divisions dv ON u.division_id = dv.division_id
    WHERE d.document_id = ?
    LIMIT 1
  `;
  const [rows] = await db.query(query, [documentId]);
  if (rows.length === 0) {
    return null;
  }

  const row = rows[0];

  // Fetch tags
  const tagsQuery = `
    SELECT
      t.tag_id,
      t.tag_name
    FROM document_tags dt
    JOIN tags t ON dt.tag_id = t.tag_id
    WHERE dt.document_id = ?
    ORDER BY t.tag_name ASC
  `;
  const [tagRows] = await db.query(tagsQuery, [documentId]);

  return {
    ...toDocumentObject(row, tagRows),
    file_path: row.file_path, // Included for server-side download/unlink operations
  };
}

/**
 * Creates a new document record.
 * Supports running within an existing database transaction connection.
 *
 * @param {object} doc
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<number>} Inserted document_id
 */
async function create(doc, connection) {
  const db = connection || pool;
  const query = `
    INSERT INTO documents (
      user_id,
      section_id,
      category_id,
      title,
      description,
      source_type,
      external_url,
      file_path,
      file_name,
      file_type,
      file_size,
      index_status,
      module,
      year,
      references_link
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const params = [
    doc.userId,
    doc.sectionId,
    doc.categoryId,
    doc.title,
    doc.description || null,
    doc.sourceType || 'file',
    doc.externalUrl || null,
    doc.filePath || null,
    doc.fileName || null,
    doc.fileType || null,
    doc.fileSize !== undefined && doc.fileSize !== null ? doc.fileSize : null,
    doc.indexStatus,
    doc.module,
    doc.year,
    doc.referencesLink || null,
  ];

  const [result] = await db.query(query, params);
  return result.insertId;
}

/**
 * Updates document metadata.
 * Supports running within an existing database transaction connection.
 *
 * @param {number} documentId
 * @param {object} updateData
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<boolean>}
 */
async function update(documentId, updateData, connection) {
  const db = connection || pool;
  const fields = [];
  const params = [];

  if (updateData.title !== undefined) {
    fields.push('title = ?');
    params.push(updateData.title);
  }
  if (updateData.description !== undefined) {
    fields.push('description = ?');
    params.push(updateData.description);
  }
  if (updateData.categoryId !== undefined) {
    fields.push('category_id = ?');
    params.push(updateData.categoryId);
  }
  if (updateData.year !== undefined) {
    fields.push('year = ?');
    params.push(updateData.year);
  }
  if (updateData.referencesLink !== undefined) {
    fields.push('references_link = ?');
    params.push(updateData.referencesLink);
  }
  if (updateData.externalUrl !== undefined) {
    fields.push('external_url = ?');
    params.push(updateData.externalUrl);
  }
  if (updateData.filePath !== undefined) {
    fields.push('file_path = ?');
    params.push(updateData.filePath);
  }
  if (updateData.fileName !== undefined) {
    fields.push('file_name = ?');
    params.push(updateData.fileName);
  }
  if (updateData.fileSize !== undefined) {
    fields.push('file_size = ?');
    params.push(updateData.fileSize);
  }
  if (updateData.fileType !== undefined) {
    fields.push('file_type = ?');
    params.push(updateData.fileType);
  }
  if (updateData.indexStatus !== undefined) {
    fields.push('index_status = ?');
    params.push(updateData.indexStatus);
  }

  if (fields.length === 0) {
    return false;
  }

  params.push(documentId);
  const query = `
    UPDATE documents
    SET ${fields.join(', ')}
    WHERE document_id = ?
  `;

  const [result] = await db.query(query, params);
  return result.affectedRows > 0;
}

/**
 * Deletes document record.
 *
 * @param {number} documentId
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<boolean>}
 */
async function deleteById(documentId, connection) {
  const db = connection || pool;
  const query = 'DELETE FROM documents WHERE document_id = ?';
  const [result] = await db.query(query, [documentId]);
  return result.affectedRows > 0;
}

/**
 * Adds multiple tags to a document in junction table document_tags.
 *
 * @param {number} documentId
 * @param {Array<number>} tagIds
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<void>}
 */
async function setTags(documentId, tagIds, connection) {
  const db = connection || pool;

  // Always clear existing tags for the document first
  await db.query('DELETE FROM document_tags WHERE document_id = ?', [documentId]);

  if (!tagIds || tagIds.length === 0) {
    return;
  }

  const values = tagIds.map((tagId) => [documentId, tagId]);
  const query = 'INSERT INTO document_tags (document_id, tag_id) VALUES ?';
  await db.query(query, [values]);
}

/**
 * Retrieves the latest documents across all modules (program, knowledge_center, sop)
 * without filtering by a specific module.
 * Only includes active documents uploaded within the rolling 30-day window.
 *
 * @param {object} [options]
 * @param {number} [options.page=1]
 * @param {number} [options.limit=5]
 * @param {Date|string} [options.referenceDate] Optional reference date for deterministic boundary testing
 * @returns {Promise<Array<object> & { items: Array<object>, totalItems: number }>}
 */
async function findRecentDocuments({ page = 1, limit = 5, referenceDate = null } = {}) {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(Math.max(1, parseInt(limit, 10) || 5), 50);
  const offset = (safePage - 1) * safeLimit;

  // Exact same JOINs for both COUNT and DATA queries to ensure identical document sets
  const joins = `
    FROM documents d
    JOIN sections s ON d.section_id = s.section_id
    JOIN categories c ON d.category_id = c.category_id
    JOIN users u ON d.user_id = u.user_id
    JOIN divisions dv ON u.division_id = dv.division_id
  `;

  // Pin a single reference timestamp in UTC for both COUNT and DATA queries to ensure identical cutoffs
  const refTimestamp = referenceDate
    ? (referenceDate instanceof Date
        ? referenceDate.toISOString().slice(0, 19).replace('T', ' ')
        : referenceDate)
    : new Date().toISOString().slice(0, 19).replace('T', ' ');

  const timeFilter = 'd.created_at >= DATE_SUB(?, INTERVAL 30 DAY)';
  const baseParams = [refTimestamp];

  const whereClause = `
    WHERE d.deleted_at IS NULL
      AND ${timeFilter}
  `;

  // 1. COUNT query (synchronous filter with DATA query)
  const countQuery = `
    SELECT COUNT(*) AS total
    ${joins}
    ${whereClause}
  `;
  const [countResult] = await pool.query(countQuery, baseParams);
  const totalItems = Number(countResult[0]?.total || 0);

  if (totalItems === 0) {
    const emptyResult = [];
    emptyResult.items = [];
    emptyResult.totalItems = 0;
    return emptyResult;
  }

  // 2. DATA query
  const dataQuery = `
    SELECT
      d.document_id,
      d.user_id,
      d.section_id,
      d.category_id,
      d.title,
      d.description,
      d.source_type,
      d.external_url,
      d.file_name,
      d.file_type,
      d.file_size,
      d.index_status,
      d.module,
      d.year,
      d.references_link,
      d.created_at,
      d.updated_at,
      d.deleted_at,
      d.deleted_by,
      s.section_name,
      c.category_name,
      u.full_name AS uploader_name,
      dv.division_name
    ${joins}
    ${whereClause}
    ORDER BY d.created_at DESC, d.document_id DESC
    LIMIT ? OFFSET ?
  `;

  const queryParams = [...baseParams, Number(safeLimit), Number(offset)];
  const [rows] = await pool.query(dataQuery, queryParams);

  if (rows.length === 0) {
    const emptyPageResult = [];
    emptyPageResult.items = [];
    emptyPageResult.totalItems = totalItems;
    return emptyPageResult;
  }

  // Batch load tags
  const docIds = rows.map((r) => r.document_id);
  const placeholders = docIds.map(() => '?').join(', ');
  const tagsQuery = `
    SELECT
      dt.document_id,
      t.tag_id,
      t.tag_name
    FROM document_tags dt
    JOIN tags t ON dt.tag_id = t.tag_id
    WHERE dt.document_id IN (${placeholders})
    ORDER BY t.tag_name ASC
  `;
  const [tagRows] = await pool.query(tagsQuery, docIds);

  const tagsByDocId = new Map();
  for (const tagRow of tagRows) {
    if (!tagsByDocId.has(tagRow.document_id)) {
      tagsByDocId.set(tagRow.document_id, []);
    }
    tagsByDocId.get(tagRow.document_id).push(tagRow);
  }

  const items = rows.map((row) => {
    const docObj = toDocumentObject(row, tagsByDocId.get(row.document_id) || []);
    // Ensure internal server file_path is NEVER leaked in public dashboard responses
    delete docObj.file_path;

    let detailPath = `/program/dokumen/${docObj.document_id}`;
    if (docObj.module === 'knowledge_center') {
      detailPath = `/knowledge-center/dokumen/${docObj.document_id}`;
    } else if (docObj.module === 'sop') {
      detailPath = `/sop/dokumen/${docObj.document_id}`;
    }
    return {
      ...docObj,
      detail_path: detailPath,
    };
  });

  const result = items;
  result.items = items;
  result.totalItems = totalItems;
  return result;
}

/**
 * Retrieves a document by ID with row-level lock (SELECT ... FOR UPDATE).
 * REQUIRES an active database transaction connection.
 * Used to serialize concurrent delete and restore operations safely.
 *
 * @param {number} documentId
 * @param {import('mysql2/promise').Connection} connection Active transaction connection
 * @returns {Promise<object|null>}
 */
async function findByIdForUpdate(documentId, connection) {
  if (!connection || typeof connection.query !== 'function') {
    throw new Error('Database transaction connection is required for findByIdForUpdate.');
  }

  const query = `
    SELECT
      d.document_id,
      d.user_id,
      d.section_id,
      d.category_id,
      d.title,
      d.description,
      d.source_type,
      d.external_url,
      d.file_path,
      d.file_name,
      d.file_type,
      d.file_size,
      d.index_status,
      d.module,
      d.year,
      d.references_link,
      d.created_at,
      d.updated_at,
      d.deleted_at,
      d.deleted_by,
      s.section_name,
      c.category_name,
      u.full_name AS uploader_name,
      dv.division_name
    FROM documents d
    JOIN sections s ON d.section_id = s.section_id
    JOIN categories c ON d.category_id = c.category_id
    JOIN users u ON d.user_id = u.user_id
    JOIN divisions dv ON u.division_id = dv.division_id
    WHERE d.document_id = ?
    LIMIT 1
    FOR UPDATE
  `;
  const [rows] = await connection.query(query, [documentId]);
  if (rows.length === 0) {
    return null;
  }

  const row = rows[0];

  const tagsQuery = `
    SELECT
      t.tag_id,
      t.tag_name
    FROM document_tags dt
    JOIN tags t ON dt.tag_id = t.tag_id
    WHERE dt.document_id = ?
    ORDER BY t.tag_name ASC
  `;
  const [tagRows] = await connection.query(tagsQuery, [documentId]);

  return {
    ...toDocumentObject(row, tagRows),
    file_path: row.file_path,
    section_id: row.section_id,
    category_id: row.category_id,
  };
}

/**
 * Marks an active document as soft-deleted by setting deleted_at = UTC_TIMESTAMP()
 * and recording the actor's user_id in deleted_by.
 * Only modifies documents that are currently active (deleted_at IS NULL).
 *
 * @param {number} documentId
 * @param {number} deletedBy User ID of the deleting user
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<boolean>} True if document was successfully soft-deleted
 */
async function softDeleteById(documentId, deletedBy, connection) {
  const db = connection || pool;
  const query = `
    UPDATE documents
    SET deleted_at = UTC_TIMESTAMP(),
        deleted_by = ?
    WHERE document_id = ?
      AND deleted_at IS NULL
  `;
  const [result] = await db.query(query, [deletedBy, documentId]);
  return result.affectedRows > 0;
}

/**
 * Restores a soft-deleted document by resetting deleted_at = NULL and deleted_by = NULL.
 * Only modifies documents that are currently deleted (deleted_at IS NOT NULL).
 *
 * @param {number} documentId
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<boolean>} True if document was successfully restored
 */
async function restoreById(documentId, connection) {
  const db = connection || pool;
  const query = `
    UPDATE documents
    SET deleted_at = NULL,
        deleted_by = NULL
    WHERE document_id = ?
      AND deleted_at IS NOT NULL
  `;
  const [result] = await db.query(query, [documentId]);
  return result.affectedRows > 0;
}

/**
 * Retrieves paginated list of soft-deleted documents (Trash).
 *
 * @param {object} [options]
 * @param {string} [options.search] Optional search keyword for title or description
 * @param {number} [options.page=1] Page number
 * @param {number} [options.limit=10] Items per page
 * @returns {Promise<{ items: Array<object>, totalItems: number }>}
 */
async function findTrash({ search, page = 1, limit = 10 } = {}) {
  const conditions = ['d.deleted_at IS NOT NULL'];
  const params = [];

  if (search && search.trim() !== '') {
    conditions.push('(d.title LIKE ? OR d.description LIKE ?)');
    const term = `%${search.trim()}%`;
    params.push(term, term);
  }

  const whereClause = `WHERE ${conditions.join(' AND ')}`;

  // 1. Count query
  const countQuery = `
    SELECT COUNT(*) AS total
    FROM documents d
    ${whereClause}
  `;
  const [countResult] = await pool.query(countQuery, params);
  const totalItems = Number(countResult[0]?.total || 0);

  if (totalItems === 0) {
    return { items: [], totalItems: 0 };
  }

  // 2. Data query
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.max(1, parseInt(limit, 10) || 10);
  const offset = (safePage - 1) * safeLimit;

  const dataQuery = `
    SELECT
      d.document_id,
      d.user_id,
      d.section_id,
      d.category_id,
      d.title,
      d.description,
      d.source_type,
      d.external_url,
      d.file_path,
      d.file_name,
      d.file_type,
      d.file_size,
      d.index_status,
      d.module,
      d.year,
      d.references_link,
      d.created_at,
      d.updated_at,
      d.deleted_at,
      d.deleted_by,
      s.section_name,
      c.category_name,
      u_up.full_name AS uploader_name,
      dv.division_name AS uploader_division_name,
      u_del.full_name AS deleter_name
    FROM documents d
    JOIN sections s ON d.section_id = s.section_id
    JOIN categories c ON d.category_id = c.category_id
    JOIN users u_up ON d.user_id = u_up.user_id
    JOIN divisions dv ON u_up.division_id = dv.division_id
    LEFT JOIN users u_del ON d.deleted_by = u_del.user_id
    ${whereClause}
    ORDER BY d.deleted_at DESC, d.document_id DESC
    LIMIT ? OFFSET ?
  `;

  const queryParams = [...params, Number(safeLimit), Number(offset)];
  const [rows] = await pool.query(dataQuery, queryParams);

  if (rows.length === 0) {
    return { items: [], totalItems };
  }

  // 3. Batch load tags for trash documents
  const docIds = rows.map((r) => r.document_id);
  const placeholders = docIds.map(() => '?').join(', ');
  const tagsQuery = `
    SELECT
      dt.document_id,
      t.tag_id,
      t.tag_name
    FROM document_tags dt
    JOIN tags t ON dt.tag_id = t.tag_id
    WHERE dt.document_id IN (${placeholders})
    ORDER BY t.tag_name ASC
  `;
  const [tagRows] = await pool.query(tagsQuery, docIds);

  const tagsByDocId = new Map();
  for (const tagRow of tagRows) {
    if (!tagsByDocId.has(tagRow.document_id)) {
      tagsByDocId.set(tagRow.document_id, []);
    }
    tagsByDocId.get(tagRow.document_id).push(tagRow);
  }

  const items = rows.map((row) => ({
    document_id: row.document_id,
    title: row.title,
    description: row.description,
    file_name: row.file_name,
    file_type: row.file_type,
    file_size: row.file_size,
    year: row.year,
    references_link: row.references_link,
    index_status: row.index_status,
    module: row.module,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
    deleted_by: row.deleted_by,
    section: {
      section_id: row.section_id,
      section_name: row.section_name,
    },
    category: {
      category_id: row.category_id,
      category_name: row.category_name,
    },
    uploader: {
      user_id: row.user_id,
      full_name: row.uploader_name,
      division_name: row.uploader_division_name,
    },
    deleter: row.deleted_by
      ? {
          user_id: row.deleted_by,
          full_name: row.deleter_name || 'Pengguna Tidak Dikenal',
        }
      : null,
    tags: (tagsByDocId.get(row.document_id) || []).map((t) => ({
      tag_id: t.tag_id,
      tag_name: t.tag_name,
    })),
  }));

  return { items, totalItems };
}

/**
 * Counts how many other active document records reference the exact same file_path.
 *
 * @param {string} filePath
 * @param {number} excludeDocumentId
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<number>}
 */
async function countOtherFileReferences(filePath, excludeDocumentId, connection) {
  if (!filePath) return 0;
  const db = connection || pool;
  const query = 'SELECT COUNT(*) AS total FROM documents WHERE file_path = ? AND document_id != ? AND deleted_at IS NULL';
  const [rows] = await db.query(query, [filePath, excludeDocumentId]);
  return rows[0]?.total || 0;
}

module.exports = {
  findAll,
  findById,
  findByIdForUpdate,
  findRecentDocuments,
  findTrash,
  softDeleteById,
  restoreById,
  create,
  update,
  deleteById,
  setTags,
  countOtherFileReferences,
};
