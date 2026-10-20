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
 * Retrieves up to 5 latest documents across all modules.
 *
 * @param {object} [params]
 * @param {number} [params.limit=5]
 * @returns {Promise<{ items: Array<object> }>}
 */
async function getRecentDocuments(params = {}) {
  const rawLimit = parseInt(params.limit, 10) || 5;
  const limit = Math.min(Math.max(1, rawLimit), 10);
  const items = await documentRepository.findRecentDocuments({ limit });
  return {
    items,
  };
}

module.exports = {
  getDashboardStats,
  getRecentDocuments,
};
