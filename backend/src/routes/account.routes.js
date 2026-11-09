'use strict';

/**
 * routes/account.routes.js
 * Express routing for self-service account endpoints (Sub-Tahap 1E).
 *
 * Mounted under /api/account in app.js:
 *   PUT /api/account/password — Change own password & revoke all active sessions
 */

const { Router } = require('express');
const accountController = require('../controllers/account.controller');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { VALID_ROLE_IDS } = require('../constants/roles');

const router = Router();

// PUT /api/account/password — Accessible to authenticated Staff, Admin, and Super Admin
router.put(
  '/password',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  accountController.changePassword
);

module.exports = router;

