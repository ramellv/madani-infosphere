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
const { ROLE_ID } = require('../constants/roles');

const router = Router();

// Read-only routes — Admin only
router.get('/', authenticate, requireRole(ROLE_ID.ADMIN), roleController.getRoles);
router.get('/:id', authenticate, requireRole(ROLE_ID.ADMIN), roleController.getRoleById);

module.exports = router;
