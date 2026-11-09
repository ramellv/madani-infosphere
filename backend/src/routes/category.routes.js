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
const { VALID_ROLE_IDS, SYSTEM_MANAGEMENT_ROLE_IDS } = require('../constants/roles');

const router = Router();

// Read routes — all valid authenticated users (used by document catalog filters and upload/edit forms)
router.get('/', authenticate, requireRole(...VALID_ROLE_IDS), categoryController.getCategories);
router.get('/:id', authenticate, requireRole(...VALID_ROLE_IDS), categoryController.getCategoryById);

// Mutation routes (Kelola Sistem) — Super Admin only
router.post(
  '/',
  authenticate,
  requireRole(...SYSTEM_MANAGEMENT_ROLE_IDS),
  categoryController.createCategory
);
router.put(
  '/:id',
  authenticate,
  requireRole(...SYSTEM_MANAGEMENT_ROLE_IDS),
  categoryController.updateCategory
);
router.delete(
  '/:id',
  authenticate,
  requireRole(...SYSTEM_MANAGEMENT_ROLE_IDS),
  categoryController.deleteCategory
);

module.exports = router;
