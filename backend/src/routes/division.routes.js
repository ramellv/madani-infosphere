'use strict';

/**
 * routes/division.routes.js
 * Express routing for divisions (Module 5B).
 *
 *   GET /api/divisions     — retrieves all divisions (Admin only)
 *   GET /api/divisions/:id — retrieves a single division (Admin only)
 */

const { Router } = require('express');
const divisionController = require('../controllers/division.controller');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { SYSTEM_MANAGEMENT_ROLE_IDS } = require('../constants/roles');

const router = Router();

// Read-only routes (Kelola Sistem) — Super Admin only
router.get('/', authenticate, requireRole(...SYSTEM_MANAGEMENT_ROLE_IDS), divisionController.getDivisions);
router.get('/:id', authenticate, requireRole(...SYSTEM_MANAGEMENT_ROLE_IDS), divisionController.getDivisionById);

module.exports = router;
