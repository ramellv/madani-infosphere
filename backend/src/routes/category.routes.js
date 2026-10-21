'use strict';

/**
 * routes/category.routes.js
 * Express routing for document categories (Module 5A).
 *
 *   GET    /api/categories     — retrieves all categories (all authenticated users)
 *   GET    /api/categories/:id — retrieves a single category (all authenticated users)
 *   POST   /api/categories     — creates a new category (Admin only)
 *   PUT    /api/categories/:id — updates an existing category (Admin only)
 *   DELETE /api/categories/:id — deletes a category (Admin only, checks document usage)
 */

const { Router } = require('express');
const categoryController = require('../controllers/category.controller');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { ROLE_ID } = require('../constants/roles');

const router = Router();

// Read routes — all authenticated users
router.get('/', authenticate, categoryController.getCategories);
router.get('/:id', authenticate, categoryController.getCategoryById);

// Mutation routes — Admin only
router.post('/', authenticate, requireRole(ROLE_ID.ADMIN), categoryController.createCategory);
router.put('/:id', authenticate, requireRole(ROLE_ID.ADMIN), categoryController.updateCategory);
router.delete('/:id', authenticate, requireRole(ROLE_ID.ADMIN), categoryController.deleteCategory);

module.exports = router;
