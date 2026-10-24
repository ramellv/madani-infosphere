'use strict';

/**
 * routes/contact.routes.js
 * Express routing for contact persons directory and management (Module 8).
 *
 * Mount point in app.js: /api/contact-persons
 *
 *   GET    /api/contact-persons                — paginated directory with search and category filter (Admin & Staff)
 *   GET    /api/contact-persons/reference-data — category and country reference data for dropdowns (Admin & Staff)
 *   GET    /api/contact-persons/:id            — single contact detail with creator info (Admin & Staff)
 *   POST   /api/contact-persons                — create a new contact person (Admin only)
 *   PUT    /api/contact-persons/:id            — update an existing contact person (Admin only)
 *   DELETE /api/contact-persons/:id            — delete a contact person (Admin only)
 */

const { Router } = require('express');
const contactController = require('../controllers/contact.controller');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { ROLE_ID } = require('../constants/roles');

const router = Router();

// Read routes — accessible to all authenticated users (Admin & Staff)
router.get('/', authenticate, contactController.getContactPersons);
router.get('/reference-data', authenticate, contactController.getContactReferenceData);
router.get('/:id', authenticate, contactController.getContactPersonById);

// Mutation routes — restricted to Admin only
router.post('/', authenticate, requireRole(ROLE_ID.ADMIN), contactController.createContactPerson);
router.put('/:id', authenticate, requireRole(ROLE_ID.ADMIN), contactController.updateContactPerson);
router.delete('/:id', authenticate, requireRole(ROLE_ID.ADMIN), contactController.deleteContactPerson);

module.exports = router;
