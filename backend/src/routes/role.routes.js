'use strict';

/**
 * routes/role.routes.js
 * Express routing for roles (Module 5B).
 *
 *   GET /api/roles     — retrieves all roles (Admin only)
 *   GET /api/roles/:id — retrieves a single role (Admin only)
 */

const { Router } = require('express');
const roleController = require('../controllers/role.controller');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { SYSTEM_MANAGEMENT_ROLE_IDS } = require('../constants/roles');

const router = Router();

// Read-only routes (Kelola Sistem) — Super Admin only
router.get('/', authenticate, requireRole(...SYSTEM_MANAGEMENT_ROLE_IDS), roleController.getRoles);
router.get('/:id', authenticate, requireRole(...SYSTEM_MANAGEMENT_ROLE_IDS), roleController.getRoleById);

module.exports = router;
