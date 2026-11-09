'use strict';

/**
 * controllers/activity-log.controller.js
 * HTTP controllers for Activity Log / Audit Trail endpoints (Revision 2 - Module 10 / Phase 2.4B).
 *
 * All endpoints are strictly restricted to Super Admin (role_id = 3).
 *
 *   GET /api/activity-logs       — Paginated, filtered, sorted activity logs list
 *   GET /api/activity-logs/:id   — Single activity log entry details
 */

const activityLogService = require('../services/activity-log.service');

/**
 * GET /api/activity-logs
 * Retrieves paginated activity logs matching query criteria.
 * Strictly restricted to Super Admin.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function getActivityLogs(req, res, next) {
  try {
    const currentUser = req.user || req.authSafeUser;
    const result = await activityLogService.getActivityLogs(req.query, currentUser);
    return res.status(200).json({
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/activity-logs/:id
 * Retrieves details of a single activity log entry.
 * Strictly restricted to Super Admin.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function getActivityLogById(req, res, next) {
  try {
    const currentUser = req.user || req.authSafeUser;
    const result = await activityLogService.getActivityLogById(req.params.id, currentUser);
    return res.status(200).json({
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getActivityLogs,
  getActivityLogById,
};
