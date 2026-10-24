'use strict';

/**
 * services/search.service.js
 * Client communication with the internal FastAPI search service.
 */

const env = require('../config/env');

/**
 * Triggers the extraction, preprocessing, and indexing pipeline for a document.
 *
 * @param {number} documentId
 * @returns {Promise<object>} Result from search service
 */
async function indexDocument(documentId) {
  try {
    const url = `${env.searchServiceUrl}/api/index/${documentId}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!res.ok) {
      const errorBody = await res.text().catch(() => '');
      console.warn(
        `[SEARCH_SERVICE] Indexing failed for document ${documentId} (status ${res.status}): ${errorBody}`
      );
      return { success: false, status: res.status, error: errorBody };
    }

    const json = await res.json();
    return json.data || json;
  } catch (err) {
    console.warn(`[SEARCH_SERVICE] Failed to reach search service for document ${documentId}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Deletes indexed entries from search service for a document.
 *
 * @param {number} documentId
 * @returns {Promise<object>}
 */
async function deleteDocumentIndex(documentId) {
  try {
    const url = `${env.searchServiceUrl}/api/index/${documentId}`;
    const res = await fetch(url, {
      method: 'DELETE',
    });

    if (!res.ok) {
      console.warn(`[SEARCH_SERVICE] Delete index returned status ${res.status} for document ${documentId}`);
      return { success: false, status: res.status };
    }

    const json = await res.json();
    return json.data || json;
  } catch (err) {
    console.warn(`[SEARCH_SERVICE] Failed to reach search service for delete on document ${documentId}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Executes a full-text hybrid Cosine Similarity and metadata search via FastAPI.
 *
 * @param {object} params
 * @param {string} params.query
 * @param {string} [params.module]
 * @param {number} [params.sectionId]
 * @param {number} [params.categoryId]
 * @param {number} [params.year]
 * @param {number} [params.page=1]
 * @param {number} [params.limit=10]
 * @returns {Promise<object>}
 */
async function searchDocuments({
  query,
  module: moduleName,
  sectionId,
  categoryId,
  year,
  page = 1,
  limit = 10,
}) {
  try {
    const url = `${env.searchServiceUrl}/api/search`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: String(query || '').trim(),
        module: moduleName || undefined,
        section_id: sectionId ? Number(sectionId) : undefined,
        category_id: categoryId ? Number(categoryId) : undefined,
        year: year ? Number(year) : undefined,
        page: Number(page) || 1,
        limit: Number(limit) || 10,
      }),
    });

    if (!res.ok) {
      const errorBody = await res.text().catch(() => '');
      console.warn(`[SEARCH_SERVICE] Search failed (status ${res.status}): ${errorBody}`);
      return null;
    }

    const json = await res.json();
    return json.data || null;
  } catch (err) {
    console.warn('[SEARCH_SERVICE] Failed to communicate with search service:', err.message);
    return null;
  }
}

/**
 * Triggers a controlled, full-corpus reindex via FastAPI. (Admin only)
 *
 * @param {object} params
 * @param {string} [params.module]
 * @returns {Promise<object>}
 */
async function reindexCorpus(params = {}) {
  try {
    const url = `${env.searchServiceUrl}/api/index/reindex-corpus`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        module: params.module || undefined,
      }),
    });

    if (!res.ok) {
      const errorBody = await res.text().catch(() => '');
      console.warn(`[SEARCH_SERVICE] Reindex corpus failed (status ${res.status}): ${errorBody}`);
      return { success: false, status: res.status, error: errorBody };
    }

    const json = await res.json();
    return json.data || json;
  } catch (err) {
    console.warn('[SEARCH_SERVICE] Failed to reach search service for corpus reindex:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Sends a file to the FastAPI search service for extractive summarization (Module 10).
 *
 * @param {Buffer|object} fileBufferOrOptions - Buffer or { fileBuffer, originalname, mimetype }
 * @param {string} [originalname]
 * @param {string} [mimetype]
 * @returns {Promise<{ status: string, summary: string, char_count: number, message: string }>}
 */
async function summarizeFile(fileBufferOrOptions, originalname, mimetype) {
  let buffer;
  let filename = 'document.pdf';
  let mime = 'application/pdf';

  if (Buffer.isBuffer(fileBufferOrOptions)) {
    buffer = fileBufferOrOptions;
    if (originalname) filename = originalname;
    if (mimetype) mime = mimetype;
  } else if (fileBufferOrOptions && typeof fileBufferOrOptions === 'object') {
    buffer = fileBufferOrOptions.fileBuffer || fileBufferOrOptions.buffer;
    filename =
      fileBufferOrOptions.originalname ||
      fileBufferOrOptions.fileName ||
      fileBufferOrOptions.filename ||
      filename;
    mime = fileBufferOrOptions.mimetype || fileBufferOrOptions.mimeType || mime;
  }

  if (!buffer || !Buffer.isBuffer(buffer)) {
    throw new Error('File buffer tidak valid untuk proses ringkasan.');
  }

  const formData = new FormData();
  const blob = new Blob([buffer], { type: mime });
  formData.append('file', blob, filename);

  const url = `${env.searchServiceUrl}/api/summarize`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(10000), // 10 second timeout
    });

    if (!res.ok) {
      const errorBody = await res.text().catch(() => '');
      console.warn(`[SEARCH_SERVICE] Summarize failed (status ${res.status}): ${errorBody}`);
      return {
        status: 'failed',
        summary: '',
        char_count: 0,
        message: 'Layanan ringkasan mengembalikan kesalahan HTTP.',
      };
    }

    let json;
    try {
      json = await res.json();
    } catch (parseErr) {
      console.warn('[SEARCH_SERVICE] Failed to parse JSON from summarize service:', parseErr.message);
      return {
        status: 'failed',
        summary: '',
        char_count: 0,
        message: 'Format respons layanan ringkasan tidak valid.',
      };
    }

    const payload = json && typeof json === 'object' && json.data ? json.data : json;
    const allowedStatuses = ['success', 'no_text', 'unsupported_format', 'failed'];
    const status = payload && allowedStatuses.includes(payload.status) ? payload.status : 'failed';

    return {
      status,
      summary: typeof payload?.summary === 'string' ? payload.summary : '',
      char_count: typeof payload?.char_count === 'number' ? payload.char_count : 0,
      message: typeof payload?.message === 'string' ? payload.message : '',
    };
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    console.warn(`[SEARCH_SERVICE] Summarize request failed (${isTimeout ? 'timeout' : err.message})`);
    throw err;
  }
}

module.exports = {
  indexDocument,
  deleteDocumentIndex,
  searchDocuments,
  reindexCorpus,
  summarizeFile,
};
