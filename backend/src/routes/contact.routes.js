'use strict';

/**
 * routes/contact.routes.js
 * Express routing for contact persons directory (Module 4 / Read-Only).
 *
 *   GET /api/contact-persons     — paginated directory with search (all authenticated users)
 *   GET /api/contact-persons/:id — single contact detail (all authenticated users)
 */

const { Router } = require('express');
const contactController = require('../controllers/contact.controller');
const authenticate = require('../middleware/authenticate');

const router = Router();

// GET /api/contact-persons — Read-only directory with search and pagination
router.get('/', authenticate, contactController.getContactPersons);

// GET /api/contact-persons/:id — Read-only single contact detail
router.get('/:id', authenticate, contactController.getContactPersonById);

module.exports = router;
