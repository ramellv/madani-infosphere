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
const { ROLE_ID } = require('../constants/roles');

const router = Router();

// GET /api/weekly-meetings — Paginated list of meetings
router.get('/', authenticate, weeklyMeetingController.getWeeklyMeetings);

// Photo endpoints (mounted before /:id to prevent route shadowing)
// GET /api/weekly-meetings/photos/:photoId — View meeting photo
router.get('/photos/:photoId', authenticate, weeklyMeetingController.getPhoto);

// DELETE /api/weekly-meetings/photos/:photoId — Delete single photo (Admin only)
router.delete('/photos/:photoId', authenticate, requireRole(ROLE_ID.ADMIN), weeklyMeetingController.deletePhoto);

// Document endpoints (mounted before /:id to prevent route shadowing)
// GET /api/weekly-meetings/:id/document/download — Download meeting document (Admin & Staff)
router.get('/:id/document/download', authenticate, meetingDocumentController.downloadDocument);

// PUT /api/weekly-meetings/:id/document — Upload or replace document (Admin only)
router.put(
  '/:id/document',
  authenticate,
  requireRole(ROLE_ID.ADMIN),
  meetingDocumentUploadMiddleware,
  meetingDocumentController.putDocument
);

// DELETE /api/weekly-meetings/:id/document — Delete document (Admin only)
router.delete(
  '/:id/document',
  authenticate,
  requireRole(ROLE_ID.ADMIN),
  meetingDocumentController.deleteDocument
);

// GET /api/weekly-meetings/:id — Meeting detail
router.get('/:id', authenticate, weeklyMeetingController.getWeeklyMeetingById);

// POST /api/weekly-meetings — Create meeting (Admin only, max 5 photos)
router.post('/', authenticate, requireRole(ROLE_ID.ADMIN), meetingUploadMiddleware, weeklyMeetingController.createWeeklyMeeting);

// PUT /api/weekly-meetings/:id — Update meeting (Admin only)
router.put('/:id', authenticate, requireRole(ROLE_ID.ADMIN), meetingUploadMiddleware, weeklyMeetingController.updateWeeklyMeeting);

// DELETE /api/weekly-meetings/:id — Delete meeting (Admin only)
router.delete('/:id', authenticate, requireRole(ROLE_ID.ADMIN), weeklyMeetingController.deleteWeeklyMeeting);

module.exports = router;
