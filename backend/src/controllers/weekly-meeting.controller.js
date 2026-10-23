'use strict';

/**
 * controllers/weekly-meeting.controller.js
 * HTTP controllers for Weekly Meeting endpoints (Module 7).
 */

const weeklyMeetingService = require('../services/weekly-meeting.service');

const PHOTO_MIME_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

/**
 * GET /api/weekly-meetings
 */
async function getWeeklyMeetings(req, res, next) {
  try {
    const result = await weeklyMeetingService.getWeeklyMeetings(req.query);
    res.status(200).json({ data: result });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/weekly-meetings/:id
 */
async function getWeeklyMeetingById(req, res, next) {
  try {
    const meetingId = parseInt(req.params.id, 10);
    const result = await weeklyMeetingService.getWeeklyMeetingById(meetingId);
    res.status(200).json({ data: result });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/weekly-meetings
 */
async function createWeeklyMeeting(req, res, next) {
  try {
    const result = await weeklyMeetingService.createWeeklyMeeting({
      user: req.user,
      body: req.body,
      files: req.files || [],
    });
    res.status(201).json({ data: result });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/weekly-meetings/:id
 */
async function updateWeeklyMeeting(req, res, next) {
  try {
    const meetingId = parseInt(req.params.id, 10);
    const result = await weeklyMeetingService.updateWeeklyMeeting({
      meetingId,
      user: req.user,
      body: req.body,
      files: req.files || [],
    });
    res.status(200).json({ data: result });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/weekly-meetings/:id
 */
async function deleteWeeklyMeeting(req, res, next) {
  try {
    const meetingId = parseInt(req.params.id, 10);
    const result = await weeklyMeetingService.deleteWeeklyMeeting({
      meetingId,
    });
    res.status(200).json({ data: result });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/weekly-meetings/photos/:photoId
 */
async function getPhoto(req, res, next) {
  try {
    const photoId = parseInt(req.params.photoId, 10);
    const { absolutePath, ext } = await weeklyMeetingService.getPhotoForServing(photoId);

    const contentType = PHOTO_MIME_TYPES[ext] || 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=86400');

    res.sendFile(absolutePath, (err) => {
      if (err) {
        if (!res.headersSent) {
          return next(err);
        }
        console.error(`[STREAM_ERROR] Gagal streaming berkas foto ${photoId}: ${err.message}`);
      }
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/weekly-meetings/photos/:photoId
 */
async function deletePhoto(req, res, next) {
  try {
    const photoId = parseInt(req.params.photoId, 10);
    const result = await weeklyMeetingService.deletePhoto({
      photoId,
    });
    res.status(200).json({ data: result });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getWeeklyMeetings,
  getWeeklyMeetingById,
  createWeeklyMeeting,
  updateWeeklyMeeting,
  deleteWeeklyMeeting,
  getPhoto,
  deletePhoto,
};
