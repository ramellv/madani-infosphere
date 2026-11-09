'use strict';

/**
 * routes/weekly-meeting.routes.js
 * Express routing for Weekly Meeting ("What's up Madani") endpoints (Module 7).
 *
 *   GET    /api/weekly-meetings                    — list meetings with pagination (authenticated)
 *   GET    /api/weekly-meetings/photos/:photoId    — serve photo (authenticated)
 *   DELETE /api/weekly-meetings/photos/:photoId    — delete photo (Admin only)
 *   GET    /api/weekly-meetings/:id                — get meeting detail (authenticated)
 *   POST   /api/weekly-meetings                    — create meeting with photos (Admin only)
 *   PUT    /api/weekly-meetings/:id                — update meeting metadata/photos (Admin only)
 *   DELETE /api/weekly-meetings/:id                — delete meeting and photos (Admin only)
 */

const { Router } = require('express');
const weeklyMeetingController = require('../controllers/weekly-meeting.controller');
const meetingDocumentController = require('../controllers/meeting-document.controller');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { meetingUploadMiddleware } = require('../middleware/meetingUpload');
const { meetingDocumentUploadMiddleware } = require('../middleware/meetingDocumentUpload');
const { VALID_ROLE_IDS } = require('../constants/roles');

const router = Router();

// GET /api/weekly-meetings — Paginated list of meetings
router.get('/', authenticate, requireRole(...VALID_ROLE_IDS), weeklyMeetingController.getWeeklyMeetings);

// Photo endpoints (mounted before /:id to prevent route shadowing)
// GET /api/weekly-meetings/photos/:photoId — View meeting photo
router.get('/photos/:photoId', authenticate, requireRole(...VALID_ROLE_IDS), weeklyMeetingController.getPhoto);

// DELETE /api/weekly-meetings/photos/:photoId — Delete single photo (Staff, Admin, Super Admin)
router.delete(
  '/photos/:photoId',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  weeklyMeetingController.deletePhoto
);

// Document endpoints (mounted before /:id to prevent route shadowing)
// GET /api/weekly-meetings/:id/document/download — Download meeting document (Staff, Admin, Super Admin)
router.get(
  '/:id/document/download',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  meetingDocumentController.downloadDocument
);

// PUT /api/weekly-meetings/:id/document — Upload or replace document (Staff, Admin, Super Admin)
router.put(
  '/:id/document',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  meetingDocumentUploadMiddleware,
  meetingDocumentController.putDocument
);

// DELETE /api/weekly-meetings/:id/document — Delete document (Staff, Admin, Super Admin)
router.delete(
  '/:id/document',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  meetingDocumentController.deleteDocument
);

// GET /api/weekly-meetings/:id — Meeting detail
router.get('/:id', authenticate, requireRole(...VALID_ROLE_IDS), weeklyMeetingController.getWeeklyMeetingById);

// POST /api/weekly-meetings — Create meeting (Staff, Admin, Super Admin, max 5 photos)
router.post(
  '/',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  meetingUploadMiddleware,
  weeklyMeetingController.createWeeklyMeeting
);

// PUT /api/weekly-meetings/:id — Update meeting (Staff, Admin, Super Admin)
router.put(
  '/:id',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  meetingUploadMiddleware,
  weeklyMeetingController.updateWeeklyMeeting
);

// DELETE /api/weekly-meetings/:id — Delete meeting (Staff, Admin, Super Admin)
router.delete(
  '/:id',
  authenticate,
  requireRole(...VALID_ROLE_IDS),
  weeklyMeetingController.deleteWeeklyMeeting
);

module.exports = router;
