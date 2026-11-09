'use strict';

/**
 * routes/auth.routes.js
 * Express routing for authentication endpoints.
 *
 * Mounted under /api/auth in app.js:
 *   POST /api/auth/login
 *   POST /api/auth/refresh
 *   POST /api/auth/logout
 *   GET  /api/auth/me
 *   GET  /api/auth/admin-check (role guard verification for TC-1.13 / AC-1.14)
 */

const { Router } = require('express');
const authController = require('../controllers/auth.controller');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { loginRateLimiter } = require('../middleware/rateLimit');
const { VALID_ROLE_IDS, ADMIN_EQUIVALENT_ROLE_IDS } = require('../constants/roles');

const router = Router();

// POST /api/auth/login
router.post('/login', loginRateLimiter, authController.login);

// POST /api/auth/refresh
router.post('/refresh', authController.refresh);

// POST /api/auth/logout
router.post('/logout', authController.logout);

// GET /api/auth/me
router.get('/me', authenticate, requireRole(...VALID_ROLE_IDS), authController.me);

// Verification route for operational admin role guard testing (Admin & Super Admin)
router.get(
  '/admin-check',
  authenticate,
  requireRole(...ADMIN_EQUIVALENT_ROLE_IDS),
  (_req, res) => {
    res.status(200).json({
      data: {
        message: 'Akses admin diizinkan.',
      },
    });
  }
);

module.exports = router;
