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

module.exports = {
  indexDocument,
  deleteDocumentIndex,
  searchDocuments,
  reindexCorpus,
};
