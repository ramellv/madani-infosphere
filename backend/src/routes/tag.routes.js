'use strict';

/**
 * routes/tag.routes.js
 * Express routing for document tags.
 *
 *   GET /api/tags — retrieves all tags
 */

const { Router } = require('express');
const tagController = require('../controllers/tag.controller');
const authenticate = require('../middleware/authenticate');

const router = Router();

// GET /api/tags
router.get('/', authenticate, tagController.getTags);

module.exports = router;
