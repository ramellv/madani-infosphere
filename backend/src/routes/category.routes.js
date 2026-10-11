'use strict';

/**
 * routes/category.routes.js
 * Express routing for document categories.
 *
 *   GET /api/categories — retrieves all categories
 */

const { Router } = require('express');
const categoryController = require('../controllers/category.controller');
const authenticate = require('../middleware/authenticate');

const router = Router();

// GET /api/categories
router.get('/', authenticate, categoryController.getCategories);

module.exports = router;
