'use strict';

/**
 * routes/dashboard.routes.js
 * Routing for Dashboard endpoints (Stats & Recent Documents).
 *
 *   GET /api/dashboard/stats            — aggregate counts for metric cards (all authenticated users)
 *   GET /api/dashboard/recent-documents — up to 5 latest documents across all modules (all authenticated users)
 */

const { Router } = require('express');
const dashboardController = require('../controllers/dashboard.controller');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { VALID_ROLE_IDS } = require('../constants/roles');

const router = Router();

// GET /api/dashboard/stats
router.get('/stats', authenticate, requireRole(...VALID_ROLE_IDS), dashboardController.getStats);

// GET /api/dashboard/recent-documents
router.get(
  '/recent-documents',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  dashboardController.getRecentDocuments
);

module.exports = router;
