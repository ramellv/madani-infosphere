'use strict';

/**
 * routes/tag.routes.js
 * Express routing for document tags (Module 5A).
 *
 *   GET    /api/tags     — retrieves all tags (all authenticated users)
 *   GET    /api/tags/:id — retrieves a single tag (all authenticated users)
 *   POST   /api/tags     — creates a new tag (Admin only)
 *   PUT    /api/tags/:id — updates an existing tag (Admin only)
 *   DELETE /api/tags/:id — deletes a tag (Admin only, unlinks from documents)
 */

const { Router } = require('express');
const tagController = require('../controllers/tag.controller');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { VALID_ROLE_IDS, SYSTEM_MANAGEMENT_ROLE_IDS } = require('../constants/roles');

const router = Router();

// Read routes — all valid authenticated users (used by document catalog filters and upload/edit forms)
router.get('/', authenticate, requireRole(...VALID_ROLE_IDS), tagController.getTags);
router.get('/:id', authenticate, requireRole(...VALID_ROLE_IDS), tagController.getTagById);

// Mutation routes (Kelola Sistem) — Super Admin only
router.post('/', authenticate, requireRole(...SYSTEM_MANAGEMENT_ROLE_IDS), tagController.createTag);
router.put('/:id', authenticate, requireRole(...SYSTEM_MANAGEMENT_ROLE_IDS), tagController.updateTag);
router.delete('/:id', authenticate, requireRole(...SYSTEM_MANAGEMENT_ROLE_IDS), tagController.deleteTag);

module.exports = router;
