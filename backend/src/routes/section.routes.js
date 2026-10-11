'use strict';

/**
 * routes/section.routes.js
 * Express routing for sections.
 *
 *   GET /api/sections — retrieves sections (optionally filtered by module)
 */

const { Router } = require('express');
const sectionController = require('../controllers/section.controller');
const authenticate = require('../middleware/authenticate');

const router = Router();

// GET /api/sections
router.get('/', authenticate, sectionController.getSections);

module.exports = router;
