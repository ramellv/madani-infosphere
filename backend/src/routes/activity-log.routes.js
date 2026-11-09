'use strict';

/**
 * routes/activity-log.routes.js
 * Express routing for Activity Log / Audit Trail endpoints (Revision 2 - Phase 2.4B).
 *
 * All endpoints require valid authentication and Super Admin authorization (role_id = 3).
 *
 *   GET /api/activity-logs       — List paginated activity logs
 *   GET /api/activity-logs/:id   — Get single activity log detail
 *
 * NOTE: Activity Log is an append-only audit trail.
 * Under no circumstances should POST, PUT, PATCH, or DELETE routes be exposed here.
 */

const { Router } = require('express');
const activityLogController = require('../controllers/activity-log.controller');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { ROLE_ID } = require('../constants/roles');

const router = Router();

// Enforce authentication and strictly Super Admin role for all activity log endpoints
router.use(authenticate);
router.use(requireRole(ROLE_ID.SUPER_ADMIN));

router.get('/', activityLogController.getActivityLogs);
router.get('/:id', activityLogController.getActivityLogById);

module.exports = router;

