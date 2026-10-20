'use strict';

/**
 * controllers/dashboard.controller.js
 * HTTP controllers for Dashboard endpoints.
 */

const dashboardService = require('../services/dashboard.service');

/**
 * GET /api/dashboard/stats
 * Returns aggregate counts for Dashboard metric cards.
 */
async function getStats(_req, res, next) {
  try {
    const data = await dashboardService.getDashboardStats();
    res.status(200).json({ data });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/dashboard/recent-documents
 * Returns up to 5 latest documents across all modules.
 */
async function getRecentDocuments(req, res, next) {
  try {
    const data = await dashboardService.getRecentDocuments(req.query);
    res.status(200).json({ data });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getStats,
  getRecentDocuments,
};
