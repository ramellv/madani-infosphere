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

const router = Router();

// GET /api/dashboard/stats
router.get('/stats', authenticate, dashboardController.getStats);

// GET /api/dashboard/recent-documents
router.get('/recent-documents', authenticate, dashboardController.getRecentDocuments);

module.exports = router;
