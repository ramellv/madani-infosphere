'use strict';

/**
 * services/dashboard.service.js
 * Business logic for Dashboard summary statistics and recent documents.
 */

const dashboardRepository = require('../repositories/dashboard.repository');
const documentRepository = require('../repositories/document.repository');

/**
 * Retrieves aggregate metrics for Dashboard.
 *
 * @returns {Promise<object>}
 */
async function getDashboardStats() {
  const stats = await dashboardRepository.getStats();
  return {
    whats_up_count: stats.whats_up_count,
    program_inisiatif_count: stats.program_inisiatif_count,
    program_doc_count: stats.program_doc_count,
    knowledge_center_count: stats.knowledge_center_count,
    sop_doc_count: stats.sop_doc_count,
    contacts_count: stats.contacts_count,
  };
}

/**
 * Retrieves latest documents across all modules within the rolling 30-day window.
 * Supports compact mode (limit 5) and expanded mode (limit 10 per page) with pagination.
 *
 * @param {object} [params]
 * @param {number|string} [params.page=1]
 * @param {number|string} [params.limit=5]
 * @returns {Promise<{ items: Array<object>, pagination: { page: number, limit: number, total_items: number, total_pages: number } }>}
 */
async function getRecentDocuments(params = {}) {
  const safePage = Math.max(1, parseInt(params.page, 10) || 1);
  const rawLimit = parseInt(params.limit, 10) || 5;
  const safeLimit = Math.min(Math.max(1, rawLimit), 50);

  const result = await documentRepository.findRecentDocuments({
    page: safePage,
    limit: safeLimit,
  });

  const items = result.items || result || [];
  const totalItems = typeof result.totalItems === 'number' ? result.totalItems : items.length;
  const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / safeLimit);

  return {
    items,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total_items: totalItems,
      total_pages: totalPages,
    },
  };
}

module.exports = {
  getDashboardStats,
  getRecentDocuments,
};
