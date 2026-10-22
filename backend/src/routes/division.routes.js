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
const { ROLE_ID } = require('../constants/roles');

const router = Router();

// Read-only routes — Admin only
router.get('/', authenticate, requireRole(ROLE_ID.ADMIN), divisionController.getDivisions);
router.get('/:id', authenticate, requireRole(ROLE_ID.ADMIN), divisionController.getDivisionById);

module.exports = router;
