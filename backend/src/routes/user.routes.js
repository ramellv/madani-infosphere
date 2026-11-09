'use strict';

/**
 * routes/user.routes.js
 * Express routing for User Management (Module 5B).
 *
 * All endpoints require authentication and Admin authorization.
 *
 *   GET    /api/users                   — List all users with details & document counts
 *   GET    /api/users/:id               — Get single user details
 *   POST   /api/users                   — Create new user with bcrypt password
 *   PUT    /api/users/:id               — Update user profile (name, division, role)
 *   PATCH  /api/users/:id/status        — Activate/deactivate user (and invalidate sessions)
 *   PUT    /api/users/:id/status        — Activate/deactivate user alias
 *   POST   /api/users/:id/reset-password — Reset user password
 */

const { Router } = require('express');
const userController = require('../controllers/user.controller');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { SYSTEM_MANAGEMENT_ROLE_IDS } = require('../constants/roles');

const router = Router();

// Apply auth and Super Admin (Kelola Sistem) authorization to all user management routes
router.use(authenticate);
router.use(requireRole(...SYSTEM_MANAGEMENT_ROLE_IDS));

router.get('/', userController.getUsers);
router.get('/:id', userController.getUserById);
router.post('/', userController.createUser);
router.put('/:id', userController.updateUser);
router.patch('/:id/status', userController.updateUserStatus);
router.put('/:id/status', userController.updateUserStatus);
router.post('/:id/reset-password', userController.resetPassword);

module.exports = router;
